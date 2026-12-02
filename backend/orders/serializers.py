from decimal import Decimal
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
        if batch is None and product is not None:
            batch = Batch.objects.filter(
                batch_product=product,
                batch_product__product_is_active=True,
            ).order_by('batch_id').first()
            if batch is None:
                raise serializers.ValidationError('This product has no registered batch available for order.')
            attrs['batch'] = batch
        if batch is None:
            raise serializers.ValidationError('A batch or product is required.')
        if attrs['quantity'] > batch.batch_quantity:
            raise serializers.ValidationError('Order quantity exceeds the available batch quantity.')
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
        order = Order.objects.create(
            order_buyer_company=user.company,
            order_placed_by=user,
        )
        for item in validated_data['items']:
            OrderItem.objects.create(
                order_item_order=order,
                order_item_batch=item['batch'],
                order_item_quantity=item['quantity'],
            )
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
            order.order_status == Order.OrderStatus.DELIVERED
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

