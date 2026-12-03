from decimal import Decimal

from django.db.models import Sum
from rest_framework import serializers
from .models import Product, Batch


class ProductSerializer(serializers.ModelSerializer):
    product_company_name = serializers.CharField(
        source='product_company.company_name',
        read_only=True,
    )

    class Meta:
        model = Product
        fields = '__all__'
        read_only_fields = ['product_company', 'product_company_name']


class BatchSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(
        source='batch_product.product_name',
        read_only=True,
    )
    product_brand = serializers.CharField(
        source='batch_product.product_company.company_name',
        read_only=True,
    )
    steel_grade = serializers.SerializerMethodField()
    certificate_hash = serializers.SerializerMethodField()
    tx_hash = serializers.SerializerMethodField()
    transaction_status = serializers.SerializerMethodField()
    batch_ordered_quantity = serializers.SerializerMethodField()

    class Meta:
        model = Batch
        fields = '__all__'
        read_only_fields = [
            'batch_product',
            'batch_current_holder',
            'product_name',
            'product_brand',
            'steel_grade',
            'certificate_hash',
            'tx_hash',
            'transaction_status',
            'batch_available_quantity',
            'batch_ordered_quantity',
        ]

    def get_extra_kwargs(self):
        extra_kwargs = super().get_extra_kwargs()
        if self.instance is not None:
            extra_kwargs.setdefault('batch_grade', {})['read_only'] = True
            extra_kwargs.setdefault('batch_quantity', {})['read_only'] = True
        return extra_kwargs

    def validate_batch_quantity(self, value):
        if value <= Decimal('0.00'):
            raise serializers.ValidationError(
                'Original batch quantity must be greater than zero.'
            )
        return value

    def get_steel_grade(self, batch):
        return batch.batch_grade or batch.batch_product.product_grade

    def get_certificate_hash(self, batch):
        document = max(
            batch.documents.all(),
            key=lambda item: item.document_uploaded_at,
            default=None,
        )
        if not document or not document.document_sha256:
            return ''
        if document.document_sha256.startswith('0x'):
            return document.document_sha256
        return '0x' + document.document_sha256

    def _get_registration_transaction(self, batch):
        return max(
            (
                transaction
                for transaction in batch.chain_transactions.all()
                if transaction.chain_tx_kind == 'REGISTER_BATCH'
            ),
            key=lambda transaction: transaction.chain_tx_created_at,
            default=None,
        )

    def get_tx_hash(self, batch):
        transaction = self._get_registration_transaction(batch)
        return transaction.chain_tx_hash if transaction else ''

    def get_transaction_status(self, batch):
        transaction = self._get_registration_transaction(batch)
        return transaction.chain_tx_status if transaction else ''

    def get_batch_ordered_quantity(self, batch):
        ordered_quantity = getattr(batch, '_batch_ordered_quantity', None)
        if ordered_quantity is None:
            ordered_quantity = batch.order_items.exclude(
                order_item_order__order_status='CANCELLED',
            ).aggregate(total=Sum('order_item_quantity'))['total']
        return ordered_quantity or Decimal('0.00')