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
    class Meta:
        model = Batch
        fields = '__all__'
        read_only_fields = [
            'batch_product',
            'batch_current_holder',
        ]