from decimal import Decimal

from django.db import IntegrityError, OperationalError, transaction
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.exceptions import ValidationError
from django.utils import timezone
from django.db.models import F

from .models import Order
from catalog.models import Batch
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
        try:
            order = serializer.save()
        except OperationalError as exc:
            if not any(
                marker in str(exc).lower()
                for marker in ('locked', 'busy', 'deadlock')
            ):
                raise
            return Response(
                {'detail': 'Inventory changed concurrently. Refresh the cart and retry.'},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(
            OrderReadSerializer(order, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )


class OrderCancelView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        user = request.user
        if user.role != User.Role.BUYER:
            return Response(
                {'detail': 'Only the buyer who placed an order can cancel it.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            with transaction.atomic():
                order = (
                    Order.objects.select_for_update()
                    .filter(pk=pk, order_placed_by=user)
                    .first()
                )
                if order is None:
                    return Response(
                        {'detail': 'Order not found.'},
                        status=status.HTTP_404_NOT_FOUND,
                    )

                if order.order_status == Order.OrderStatus.CANCELLED:
                    return Response(
                        OrderReadSerializer(
                            order,
                            context={'request': request},
                        ).data,
                        status=status.HTTP_200_OK,
                    )
                if order.order_status != Order.OrderStatus.PLACED:
                    return Response(
                        {'detail': 'Only placed orders can be cancelled.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if ChainTx.objects.filter(
                    chain_tx_order=order,
                    chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY,
                ).exists():
                    return Response(
                        {
                            'detail': (
                                'This order cannot be cancelled because a custody '
                                'transfer has already been initiated.'
                            ),
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                items = list(
                    order.items.order_by('order_item_batch_id').values(
                        'order_item_batch_id',
                        'order_item_quantity',
                    )
                )
                quantities_by_batch = {}
                for item in items:
                    batch_id = item['order_item_batch_id']
                    quantities_by_batch[batch_id] = (
                        quantities_by_batch.get(batch_id, Decimal('0.00'))
                        + item['order_item_quantity']
                    )

                locked_batch_ids = list(
                    Batch.objects.select_for_update()
                    .filter(pk__in=sorted(quantities_by_batch))
                    .order_by('pk')
                    .values_list('pk', flat=True)
                )
                if len(locked_batch_ids) != len(quantities_by_batch):
                    raise ValidationError(
                        'Unable to restore stock for one or more order batches.'
                    )

                changed = Order.objects.filter(
                    pk=order.pk,
                    order_status=Order.OrderStatus.PLACED,
                ).update(
                    order_status=Order.OrderStatus.CANCELLED,
                    order_updated_at=timezone.now(),
                )
                if changed != 1:
                    order.refresh_from_db()
                    if order.order_status == Order.OrderStatus.CANCELLED:
                        return Response(
                            OrderReadSerializer(
                                order,
                                context={'request': request},
                            ).data,
                            status=status.HTTP_200_OK,
                        )
                    return Response(
                        {'detail': 'The order status changed; refresh and try again.'},
                        status=status.HTTP_409_CONFLICT,
                    )

                for batch_id in sorted(quantities_by_batch):
                    quantity = quantities_by_batch[batch_id]
                    restored = Batch.objects.filter(
                        pk=batch_id,
                        batch_available_quantity__lte=F('batch_quantity') - quantity,
                    ).update(
                        batch_available_quantity=F('batch_available_quantity') + quantity,
                        batch_updated_at=timezone.now(),
                    )
                    if restored != 1:
                        raise ValidationError(
                            'Stock restoration would exceed the original batch quantity.'
                        )

                order.refresh_from_db()
        except OperationalError as exc:
            if not any(
                marker in str(exc).lower()
                for marker in ('locked', 'busy', 'deadlock')
            ):
                raise
            return Response(
                {'detail': 'Inventory changed concurrently. Refresh and retry cancellation.'},
                status=status.HTTP_409_CONFLICT,
            )

        return Response(
            OrderReadSerializer(order, context={'request': request}).data,
            status=status.HTTP_200_OK,
        )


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
        if order.order_status != Order.OrderStatus.PLACED:
            return Response(
                {'detail': 'Only placed orders can be delivered.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        batches_by_id = {
            item.order_item_batch_id: item.order_item_batch
            for item in order.items.all()
        }
        for batch in batches_by_id.values():
            try:
                with transaction.atomic():
                    locked_order = Order.objects.select_for_update().get(pk=order.pk)
                    if locked_order.order_status != Order.OrderStatus.PLACED:
                        raise ValidationError(
                            'Only placed orders can receive a custody transfer.'
                        )
                    tx = ChainTx.objects.filter(
                        chain_tx_order=order,
                        chain_tx_batch=batch,
                        chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY,
                    ).first()
                    is_new_transfer = tx is None
                    if is_new_transfer:
                        tx = ChainTx.objects.create(
                            chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY,
                            chain_tx_batch=batch,
                            chain_tx_order=order,
                            chain_tx_from_company=batch.batch_current_holder,
                            chain_tx_to_company=order.order_buyer_company,
                            chain_tx_status=ChainTx.TransactionStatus.PENDING,
                        )
            except IntegrityError:
                tx = ChainTx.objects.get(
                    chain_tx_order=order,
                    chain_tx_batch=batch,
                    chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY,
                )
                is_new_transfer = False

            if is_new_transfer:
                try:
                    tx.chain_tx_hash = transfer_custody_on_chain(
                        batch_code=batch.batch_code,
                        from_party=tx.chain_tx_from_company.company_name,
                        to_party=tx.chain_tx_to_company.company_name,
                        order_id=order.order_id,
                    )
                    tx.save(update_fields=['chain_tx_hash'])
                except RuntimeError:
                    return Response(
                        {
                            'detail': (
                                'Custody transfer submission could not be verified. '
                                'The pending transfer will not be submitted again automatically.'
                            ),
                        },
                        status=status.HTTP_503_SERVICE_UNAVAILABLE,
                    )

            if (
                tx.chain_tx_status == ChainTx.TransactionStatus.PENDING
                and tx.chain_tx_hash
            ):
                try:
                    receipt = wait_for_transaction_receipt(tx.chain_tx_hash)
                except RuntimeError:
                    return Response(
                        {'detail': 'Custody transfer receipt could not be checked; retry to check this transaction.'},
                        status=status.HTTP_503_SERVICE_UNAVAILABLE,
                    )
                tx.chain_tx_status = receipt['status']
                tx.chain_tx_block_number = receipt['block_number']
                tx.save(update_fields=['chain_tx_status', 'chain_tx_block_number'])

            if tx.chain_tx_status != ChainTx.TransactionStatus.CONFIRMED:
                raise ValidationError(
                    'Custody transfer is pending or failed and could not be confirmed on-chain.'
                )

        with transaction.atomic():
            order = Order.objects.select_for_update().get(pk=order.pk)
            if order.order_status != Order.OrderStatus.PLACED:
                raise ValidationError(
                    'Order status changed before delivery could be completed.'
                )
            for batch in batches_by_id.values():
                batch.batch_current_holder = order.order_buyer_company
                batch.save(update_fields=['batch_current_holder', 'batch_updated_at'])
            if order.order_status != Order.OrderStatus.DELIVERED:
                order.order_status = Order.OrderStatus.DELIVERED
                order.save(update_fields=['order_status', 'order_updated_at'])

        custody_transactions = [
            {
                'transaction_hash': tx.chain_tx_hash,
                'status': tx.chain_tx_status,
                'block_number': tx.chain_tx_block_number,
            }
            for tx in ChainTx.objects.filter(
                chain_tx_order=order,
                chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY,
            )
        ]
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