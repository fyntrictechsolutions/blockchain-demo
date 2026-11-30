from django.db import transaction
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Order
from .serializers import OrderCreateSerializer, OrderReadSerializer
from chain.models import ChainTx
from accounts.models import User


class IsAdminUserRole(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and (request.user.role == User.Role.ADMIN or request.user.is_staff)
        )


class OrderListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = (
            Order.objects.prefetch_related('items__order_item_batch')
            .select_related('order_buyer_company')
            .order_by('-order_created_at')
        )
        if user.role == User.Role.ADMIN or user.is_staff:
            return qs
        if user.company:
            return qs.filter(order_buyer_company=user.company)
        return qs.filter(order_placed_by=user)

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return OrderCreateSerializer
        return OrderReadSerializer

    def create(self, request, *args, **kwargs):
        serializer = OrderCreateSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        order = serializer.save()
        return Response(OrderReadSerializer(order).data, status=status.HTTP_201_CREATED)


class OrderDeliverView(APIView):
    permission_classes = [IsAdminUserRole]

    def post(self, request, pk):
        try:
            order = Order.objects.prefetch_related('items__order_item_batch').get(pk=pk)
        except Order.DoesNotExist:
            return Response({'detail': 'Order not found.'}, status=status.HTTP_404_NOT_FOUND)

        if order.order_status == Order.OrderStatus.DELIVERED:
            return Response({'detail': 'Order is already delivered.'}, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            order.order_status = Order.OrderStatus.DELIVERED
            order.save(update_fields=['order_status', 'order_updated_at'])

            for item in order.items.all():
                batch = item.order_item_batch
                from_company = batch.batch_current_holder
                to_company = order.order_buyer_company

                batch.batch_current_holder = to_company
                batch.save(update_fields=['batch_current_holder', 'batch_updated_at'])

                ChainTx.objects.create(
                    chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY,
                    chain_tx_batch=batch,
                    chain_tx_order=order,
                    chain_tx_from_company=from_company,
                    chain_tx_to_company=to_company,
                    chain_tx_status=ChainTx.TransactionStatus.PENDING,
                )

        return Response(OrderReadSerializer(order).data, status=status.HTTP_200_OK)