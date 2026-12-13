
from django.db import transaction
from decimal import Decimal

from rest_framework import serializers
from chain.models import ChainTx
from .models import Order, OrderItem
from catalog.models import Batch
from accounts.models import User


class OrderItemCreateSerializer(serializers.Serializer):
    batch = serializers.PrimaryKeyRelatedField(
        queryset=Batch.objects.all()
    )

    quantity = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal('0.01')
    )


class OrderItemReadSerializer(serializers.ModelSerializer):

    batch_code = serializers.CharField(
        source='order_item_batch.batch_code',
        read_only=True
    )

    product_name = serializers.CharField(
        source='order_item_batch.batch_product.product_name',
        read_only=True
    )

    class Meta:
        model = OrderItem
        fields = [
            'order_item_id',
            'order_item_batch',
            'batch_code',
            'product_name',
            'order_item_quantity'
        ]


class OrderCreateSerializer(serializers.Serializer):
    items = OrderItemCreateSerializer(
        many=True,
        min_length=1
    )

    def validate(self, attrs):
        user = self.context['request'].user

        # Only buyers can place orders
        if user.role != User.Role.BUYER:
            raise serializers.ValidationError(
                'Only buyers can place orders.'
            )

        # Buyer must be linked to an active buyer company
        if (
            user.company is None
            or user.company.company_type != 'BUYER'
            or not user.company.company_is_active
        ):
            raise serializers.ValidationError(
                'Your account must be linked to an active buyer company.'
            )

        batch_ids = [
            item['batch'].pk for item in attrs['items']
        ]

        # Prevent the same batch from appearing more than once
        if len(batch_ids) != len(set(batch_ids)):
            raise serializers.ValidationError(
                'The same batch cannot be added more than once. '
                'Update its quantity instead.'
            )

        # Basic stock and product validation
        for item in attrs['items']:
            batch = item['batch']
            quantity = item['quantity']

            if not batch.batch_product.product_is_active:
                raise serializers.ValidationError(
                    f'Product for batch {batch.batch_code} is inactive.'
                )

            if quantity > batch.batch_quantity:
                raise serializers.ValidationError(
                    f'Insufficient stock for batch {batch.batch_code}. '
                    f'Available quantity: {batch.batch_quantity}.'
                )

        return attrs

    def create(self, validated_data):
        user = self.context['request'].user
        items = validated_data['items']

        # All checkout operations succeed or fail together
        with transaction.atomic():

            batch_ids = [
                item['batch'].pk for item in items
            ]

            # Lock batches to prevent simultaneous checkouts
            locked_batches = {
                batch.pk: batch
                for batch in Batch.objects.select_for_update()
                .select_related('batch_product')
                .filter(pk__in=batch_ids)
                .order_by('pk')
            }

            # Recheck stock using locked database records
            for item in items:
                batch_id = item['batch'].pk
                batch = locked_batches.get(batch_id)
                quantity = item['quantity']

                if batch is None:
                    raise serializers.ValidationError(
                        'One of the selected batches no longer exists.'
                    )

                if not batch.batch_product.product_is_active:
                    raise serializers.ValidationError(
                        f'Product for batch {batch.batch_code} is inactive.'
                    )

                if quantity > batch.batch_quantity:
                    raise serializers.ValidationError(
                        f'Insufficient stock for batch {batch.batch_code}. '
                        f'Available quantity: {batch.batch_quantity}.'
                    )

            # Create the order
            order = Order.objects.create(
                order_buyer_company=user.company,
                order_placed_by=user,
            )

            # Create order items and deduct stock
            for item in items:
                batch = locked_batches[item['batch'].pk]
                quantity = item['quantity']

                OrderItem.objects.create(
                    order_item_order=order,
                    order_item_batch=batch,
                    order_item_quantity=quantity,
                )

                batch.batch_quantity -= quantity

                batch.save(update_fields=[
                    'batch_quantity',
                    'batch_updated_at'
                ])

        return order


class OrderReadSerializer(serializers.ModelSerializer):
    items = OrderItemReadSerializer(
        many=True,
        read_only=True
    )

    buyer_company_name = serializers.CharField(
        source='order_buyer_company.company_name',
        read_only=True
    )

    custody_transfer = serializers.SerializerMethodField()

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
            'custody_transfer',
        ]

    def get_custody_transfer(self, order):
        tx = (
            ChainTx.objects
            .filter(
                chain_tx_order=order,
                chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY
            )
            .select_related(
                'chain_tx_from_company',
                'chain_tx_to_company'
            )
            .order_by('-chain_tx_created_at')
            .first()
        )

        if not tx:
            return None

        return {
            'transaction_hash': tx.chain_tx_hash,
            'status': tx.chain_tx_status,
            'block_number': tx.chain_tx_block_number,
            'from_company': (
                tx.chain_tx_from_company.company_name
                if tx.chain_tx_from_company else None
            ),
            'to_company': (
                tx.chain_tx_to_company.company_name
                if tx.chain_tx_to_company else None
            ),
            'etherscan_url': (
                f'https://sepolia.etherscan.io/tx/{tx.chain_tx_hash}'
                if tx.chain_tx_hash else None
            ),
        }