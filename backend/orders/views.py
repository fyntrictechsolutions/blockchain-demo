from django.db import transaction
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.exceptions import ValidationError

from .models import Order
from .serializers import OrderCreateSerializer, OrderReadSerializer
from chain.models import ChainTx
from accounts.models import User
from accounts.permissions import is_manufacturer_owner
from chain.services import transfer_custody_on_chain, wait_for_transaction_receipt


class OrderListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = (
            Order.objects.prefetch_related(
                'items__order_item_batch__batch_product__product_company'
            )
            .select_related('order_buyer_company')
            .order_by('-order_created_at')
        )
        if is_manufacturer_owner(user):
            return qs
        if user.role == User.Role.BUYER:
            return qs.filter(order_placed_by=user)
        if user.role == User.Role.MANUFACTURER and user.company_id:
            return qs.filter(
                items__order_item_batch__batch_product__product_company_id=user.company_id
            ).distinct()
        return qs.none()

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return OrderCreateSerializer
        return OrderReadSerializer

    def create(self, request, *args, **kwargs):
        if request.user.role != User.Role.BUYER:
            raise ValidationError('Only buyer accounts can place orders.')
        serializer = OrderCreateSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        order = serializer.save()
        return Response(OrderReadSerializer(order).data, status=status.HTTP_201_CREATED)


class OrderDeliverView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        user = request.user
        if user.role != User.Role.MANUFACTURER:
            return Response(
                {'detail': 'Only manufacturers can update delivery status.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            order = Order.objects.prefetch_related(
                'items__order_item_batch__batch_product__product_company'
            ).get(pk=pk)
        except Order.DoesNotExist:
            return Response({'detail': 'Order not found.'}, status=status.HTTP_404_NOT_FOUND)

        if not is_manufacturer_owner(user):
            if (
                user.company_id is None
                or not order.items.exists()
                or order.items.exclude(
                    order_item_batch__batch_product__product_company_id=user.company_id
                ).exists()
            ):
                return Response(
                    {'detail': 'You can only deliver orders containing your company’s products.'},
                    status=status.HTTP_403_FORBIDDEN,
                )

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

                tx = ChainTx.objects.create(
                    chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY,
                    chain_tx_batch=batch,
                    chain_tx_order=order,
                    chain_tx_from_company=from_company,
                    chain_tx_to_company=to_company,
                    chain_tx_hash=transfer_custody_on_chain(
                        batch_code=batch.batch_code,
                        to_company=to_company.company_name,
                    ),
                    chain_tx_status=ChainTx.TransactionStatus.PENDING,
                )
                receipt = wait_for_transaction_receipt(tx.chain_tx_hash)
                tx.chain_tx_status = receipt['status']
                tx.chain_tx_block_number = receipt['block_number']
                tx.save(update_fields=['chain_tx_status', 'chain_tx_block_number'])
                if tx.chain_tx_status != ChainTx.TransactionStatus.CONFIRMED:
                    raise ValidationError(
                        'Custody transfer is pending or failed and could not be confirmed on-chain.'
                    )

        custody_transactions = []
        for tx in ChainTx.objects.filter(
            chain_tx_order=order,
            chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY,
        ):
            custody_transactions.append({
                'transaction_hash': tx.chain_tx_hash,
                'status': tx.chain_tx_status,
                'block_number': tx.chain_tx_block_number,
            })
        response_data = OrderReadSerializer(order).data
        response_data['blockchain_confirmed'] = bool(
            custody_transactions and all(
                item['status'] == ChainTx.TransactionStatus.CONFIRMED
                for item in custody_transactions
            )
        )
        response_data['custody_transfer'] = (
            custody_transactions[0] if custody_transactions else None
        )
        return Response(response_data, status=status.HTTP_200_OK)