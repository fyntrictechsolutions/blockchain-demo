from decimal import Decimal

from django.db import transaction
from django.db.models import F
from django.utils import timezone
from rest_framework import serializers
from .models import Order, OrderItem
from catalog.models import Batch, Product
from accounts.models import User
from accounts.permissions import is_manufacturer_owner


class OrderItemCreateSerializer(serializers.Serializer):
    batch = serializers.PrimaryKeyRelatedField(queryset=Batch.objects.all(), required=False)
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.all(), required=False)
    quantity = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal('0.01'))

    def validate(self, attrs):
        batch = attrs.get('batch')
        product = attrs.get('product')
        if batch is None:
            raise serializers.ValidationError(
                'Select a specific batch before placing an order.'
            )
        if product is not None and batch.batch_product_id != product.product_id:
            raise serializers.ValidationError(
                'The selected batch does not belong to this product.'
            )
        if attrs['quantity'] > batch.batch_available_quantity:
            raise serializers.ValidationError(
                'Order quantity exceeds the available batch stock.'
            )
        return attrs


class OrderItemReadSerializer(serializers.ModelSerializer):
    batch_code = serializers.CharField(source='order_item_batch.batch_code', read_only=True)
    product_company_id = serializers.IntegerField(
        source='order_item_batch.batch_product.product_company_id',
        read_only=True,
    )

    class Meta:
        model = OrderItem
        fields = [
            'order_item_id',
            'order_item_batch',
            'batch_code',
            'product_company_id',
            'order_item_quantity',
        ]


class OrderCreateSerializer(serializers.Serializer):
    items = OrderItemCreateSerializer(many=True, min_length=1)

    def validate(self, attrs):
        user = self.context['request'].user
        if user.role != User.Role.BUYER:
            raise serializers.ValidationError('Only buyer accounts can place orders.')
        if user.company is None:
            raise serializers.ValidationError('Buyer account must be linked to a company.')
        return attrs

    def create(self, validated_data):
        user = self.context['request'].user
        quantities_by_batch = {}
        batch_by_id = {}
        for item in validated_data['items']:
            batch = item['batch']
            batch_id = batch.pk
            quantities_by_batch[batch_id] = (
                quantities_by_batch.get(batch_id, Decimal('0.00'))
                + item['quantity']
            )
            batch_by_id[batch_id] = batch

        with transaction.atomic():
            locked_batches = {
                batch.pk: batch
                for batch in Batch.objects.select_for_update()
                .filter(pk__in=sorted(quantities_by_batch))
                .order_by('pk')
            }
            if len(locked_batches) != len(quantities_by_batch):
                raise serializers.ValidationError(
                    {'items': 'One or more selected batches are no longer available.'}
                )

            for batch_id in sorted(quantities_by_batch):
                batch = locked_batches[batch_id]
                quantity = quantities_by_batch[batch_id]
                updated = Batch.objects.filter(
                    pk=batch_id,
                    batch_available_quantity__gte=quantity,
                ).update(
                    batch_available_quantity=F('batch_available_quantity') - quantity,
                    batch_updated_at=timezone.now(),
                )
                if updated != 1:
                    raise serializers.ValidationError({
                        'items': (
                            f'Not enough available stock remains for batch '
                            f'{batch.batch_code}. Refresh the cart and try again.'
                        ),
                    })

            order = Order.objects.create(
                order_buyer_company=user.company,
                order_placed_by=user,
            )
            OrderItem.objects.bulk_create([
                OrderItem(
                    order_item_order=order,
                    order_item_batch=batch_by_id[batch_id],
                    order_item_quantity=quantities_by_batch[batch_id],
                )
                for batch_id in sorted(quantities_by_batch)
            ])
        return order


class OrderReadSerializer(serializers.ModelSerializer):
    items = OrderItemReadSerializer(many=True, read_only=True)
    buyer_company_name = serializers.CharField(source='order_buyer_company.company_name', read_only=True)
    can_deliver = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'order_id',
            'order_buyer_company',
            'buyer_company_name',
            'order_placed_by',
            'order_status',
            'order_created_at',
            'order_updated_at',
            'items',
            'can_deliver',
        ]

    def get_can_deliver(self, order):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if (
            order.order_status != Order.OrderStatus.PLACED
            or user is None
            or not user.is_authenticated
            or user.role != User.Role.MANUFACTURER
        ):
            return False
        if is_manufacturer_owner(user):
            return True
        if user.company_id is None or not order.items.exists():
            return False
        return not order.items.exclude(
            order_item_batch__batch_product__product_company_id=user.company_id
        ).exists()

