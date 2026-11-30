from rest_framework import serializers
from .models import Order, OrderItem
from catalog.models import Batch


class OrderItemCreateSerializer(serializers.Serializer):
    batch = serializers.PrimaryKeyRelatedField(queryset=Batch.objects.all())
    quantity = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0.01)


class OrderItemReadSerializer(serializers.ModelSerializer):
    batch_code = serializers.CharField(source='order_item_batch.batch_code', read_only=True)

    class Meta:
        model = OrderItem
        fields = ['order_item_id', 'order_item_batch', 'batch_code', 'order_item_quantity']


class OrderCreateSerializer(serializers.Serializer):
    items = OrderItemCreateSerializer(many=True, min_length=1)

    def validate(self, attrs):
        user = self.context['request'].user
        if user.role != user.Role.ADMIN and user.company is None:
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
        ]

