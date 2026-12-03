from django.db import transaction

from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Order
from .serializers import OrderCreateSerializer, OrderReadSerializer

from catalog.models import Batch
from chain.models import ChainTx
from chain.services import (
    transfer_custody_on_chain,
    wait_for_transaction_receipt
)

from accounts.models import User


class IsAdminUserRole(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and (
                request.user.role == User.Role.ADMIN
                or request.user.is_staff
            )
        )


def send_custody_tx(chain_tx, order):
    """
    Sends custody transfer to blockchain
    and updates the ChainTx record.
    """

    try:
        # The contract takes fromParty and toParty as strings (company IDs)
        tx_hash = transfer_custody_on_chain(
            chain_tx.chain_tx_batch.batch_code,
            str(chain_tx.chain_tx_from_company.company_id),
            str(chain_tx.chain_tx_to_company.company_id),
            order.order_id,
        )

        chain_tx.chain_tx_hash = tx_hash
        chain_tx.save(update_fields=['chain_tx_hash'])

        receipt = wait_for_transaction_receipt(tx_hash)

        chain_tx.chain_tx_status = receipt['status']
        chain_tx.chain_tx_block_number = receipt['block_number']

    except Exception as exc:
        print(
            f"[BLOCKCHAIN] Custody transfer failed "
            f"for order {order.order_id}: {exc}"
        )

        chain_tx.chain_tx_status = ChainTx.TransactionStatus.FAILED

    chain_tx.save(
        update_fields=[
            'chain_tx_status',
            'chain_tx_block_number'
        ]
    )


class OrderListCreateView(generics.ListCreateAPIView):

    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user

        qs = (
            Order.objects
            .prefetch_related('items__order_item_batch')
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
        serializer = OrderCreateSerializer(
            data=request.data,
            context={'request': request}
        )

        serializer.is_valid(raise_exception=True)

        order = serializer.save()

        return Response(
            OrderReadSerializer(order).data,
            status=status.HTTP_201_CREATED
        )


class OrderDeliverView(APIView):

    permission_classes = [IsAdminUserRole]

    def post(self, request, pk):

        chain_txs = []

        # Database operations
        with transaction.atomic():

            try:
                order = (
                    Order.objects
                    .select_for_update()
                    .select_related('order_buyer_company')
                    .prefetch_related('items__order_item_batch')
                    .get(pk=pk)
                )

            except Order.DoesNotExist:
                return Response(
                    {'detail': 'Order not found.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            # Only PLACED orders can be delivered
            if order.order_status != Order.OrderStatus.PLACED:
                return Response(
                    {'detail': 'Only placed orders can be delivered.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            order_items = list(order.items.all())

            if not order_items:
                return Response(
                    {'detail': 'This order has no items.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            batch_ids = sorted(
                item.order_item_batch_id
                for item in order_items
            )

            batches = {
                batch.pk: batch
                for batch in Batch.objects
                .select_for_update()
                .select_related('batch_current_holder')
                .filter(pk__in=batch_ids)
                .order_by('pk')
            }

            # Update order and batch custody in database
            for item in order_items:

                batch = batches[item.order_item_batch_id]

                from_company = batch.batch_current_holder
                to_company = order.order_buyer_company

                if from_company is None:
                    return Response(
                        {
                            'detail': (
                                f'Batch {batch.batch_code} '
                                'has no current holder.'
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST
                    )

                batch.batch_current_holder = to_company

                batch.save(
                    update_fields=[
                        'batch_current_holder',
                        'batch_updated_at'
                    ]
                )

                chain_tx = ChainTx.objects.create(
                    chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY,
                    chain_tx_batch=batch,
                    chain_tx_order=order,
                    chain_tx_from_company=from_company,
                    chain_tx_to_company=to_company,
                    chain_tx_status=ChainTx.TransactionStatus.PENDING,
                )

                chain_txs.append(chain_tx)

            order.order_status = Order.OrderStatus.DELIVERED

            order.save(
                update_fields=[
                    'order_status',
                    'order_updated_at'
                ]
            )

        # Blockchain operations happen after database transaction
        for chain_tx in chain_txs:
            send_custody_tx(chain_tx, order)

        order.refresh_from_db()

        return Response(
            OrderReadSerializer(order).data,
            status=status.HTTP_200_OK
        )


class OrderCancelView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):

        with transaction.atomic():

            try:
                order = Order.objects.select_for_update().get(pk=pk)

            except Order.DoesNotExist:
                return Response(
                    {'detail': 'Order not found.'},
                    status=status.HTTP_404_NOT_FOUND
                )

            # Only the buyer who placed the order can cancel it
            if order.order_placed_by_id != request.user.id:
                return Response(
                    {'detail': 'You cannot cancel this order.'},
                    status=status.HTTP_403_FORBIDDEN
                )

            # Only PLACED orders can be cancelled
            if order.order_status != Order.OrderStatus.PLACED:
                return Response(
                    {
                        'detail': (
                            'Only placed orders can be cancelled.'
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST
                )

            items = list(
                order.items.all().order_by('order_item_batch_id')
            )

            batch_ids = sorted(
                item.order_item_batch_id for item in items
            )

            batches = {
                batch.pk: batch
                for batch in Batch.objects
                .select_for_update()
                .filter(pk__in=batch_ids)
                .order_by('pk')
            }

            # Restore stock
            for item in items:

                batch = batches[item.order_item_batch_id]

                batch.batch_quantity += item.order_item_quantity

                batch.save(
                    update_fields=[
                        'batch_quantity',
                        'batch_updated_at'
                    ]
                )

            # Update order status
            order.order_status = Order.OrderStatus.CANCELLED

            order.save(
                update_fields=[
                    'order_status',
                    'order_updated_at'
                ]
            )

        return Response(
            OrderReadSerializer(order).data,
            status=status.HTTP_200_OK
        )