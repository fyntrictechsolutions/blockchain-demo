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
    Submit a custody transaction if it has no hash.
    If a hash already exists, check its receipt instead of
    submitting another transaction.
    """

    try:
        # Reuse an existing transaction hash when retrying.
        if not chain_tx.chain_tx_hash:
            tx_hash = transfer_custody_on_chain(
                chain_tx.chain_tx_batch.batch_code,
                str(chain_tx.chain_tx_from_company.company_id),
                str(chain_tx.chain_tx_to_company.company_id),
                order.order_id,
            )

            chain_tx.chain_tx_hash = tx_hash
            chain_tx.save(update_fields=["chain_tx_hash"])

        # Wait for the blockchain receipt.
        receipt = wait_for_transaction_receipt(
            chain_tx.chain_tx_hash
        )

        receipt_status = receipt.get("status", "PENDING")

        if receipt_status not in (
            ChainTx.TransactionStatus.CONFIRMED,
            ChainTx.TransactionStatus.FAILED,
            ChainTx.TransactionStatus.PENDING,
        ):
            receipt_status = ChainTx.TransactionStatus.PENDING

        chain_tx.chain_tx_status = receipt_status
        chain_tx.chain_tx_block_number = receipt.get("block_number")

        chain_tx.save(
            update_fields=[
                "chain_tx_status",
                "chain_tx_block_number",
            ]
        )

        return {
            "chain_tx_id": chain_tx.chain_tx_id,
            "batch_code": chain_tx.chain_tx_batch.batch_code,
            "transaction_hash": chain_tx.chain_tx_hash,
            "status": receipt_status,
            "block_number": chain_tx.chain_tx_block_number,
        }

    except Exception as exc:
        print(
            f"[BLOCKCHAIN] Custody transfer failed "
            f"for order {order.order_id}: {exc}"
        )

        chain_tx.chain_tx_status = ChainTx.TransactionStatus.FAILED

        chain_tx.save(
            update_fields=["chain_tx_status"]
        )

        return {
            "chain_tx_id": chain_tx.chain_tx_id,
            "batch_code": chain_tx.chain_tx_batch.batch_code,
            "transaction_hash": chain_tx.chain_tx_hash,
            "status": ChainTx.TransactionStatus.FAILED,
            "block_number": None,
            "error": str(exc),
        }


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

        with transaction.atomic():

            try:
                order = (
                    Order.objects
                    .select_for_update()
                    .select_related("order_buyer_company")
                    .prefetch_related("items__order_item_batch")
                    .get(pk=pk)
                )

            except Order.DoesNotExist:
                return Response(
                    {"detail": "Order not found."},
                    status=status.HTTP_404_NOT_FOUND
                )

            if order.order_status == Order.OrderStatus.DELIVERED:
                return Response(
                    {"detail": "This order is already delivered."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if order.order_status != Order.OrderStatus.PLACED:
                return Response(
                    {"detail": "Only placed orders can be delivered."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if not order.order_buyer_company:
                return Response(
                    {"detail": "The order has no buyer company."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            order_items = list(order.items.all())

            if not order_items:
                return Response(
                    {"detail": "This order has no items."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            batch_ids = sorted({
                item.order_item_batch_id
                for item in order_items
            })

            batches = {
                batch.pk: batch
                for batch in Batch.objects
                .select_for_update()
                .select_related("batch_current_holder")
                .filter(pk__in=batch_ids)
                .order_by("pk")
            }

            transaction_results = []

            # Process each batch separately.
            for item in order_items:

                batch = batches.get(item.order_item_batch_id)

                if batch is None:
                    return Response(
                        {"detail": "An order batch could not be found."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                to_company = order.order_buyer_company

                # Find the latest custody transaction for this
                # order and batch. This makes retries safer.
                previous_tx = (
                    ChainTx.objects
                    .filter(
                        chain_tx_order=order,
                        chain_tx_batch=batch,
                        chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY,
                    )
                    .order_by("-chain_tx_id")
                    .first()
                )

                # A previously confirmed transaction should not
                # be submitted again.
                if (
                    previous_tx
                    and previous_tx.chain_tx_status
                    == ChainTx.TransactionStatus.CONFIRMED
                ):

                    if previous_tx.chain_tx_to_company_id != to_company.company_id:
                        return Response(
                            {
                                "detail": (
                                    f"Batch {batch.batch_code} has a "
                                    "conflicting confirmed custody transaction."
                                )
                            },
                            status=status.HTTP_409_CONFLICT
                        )

                    # Synchronize Django with the confirmed transfer.
                    if batch.batch_current_holder_id != to_company.company_id:
                        batch.batch_current_holder = to_company

                        batch.save(
                            update_fields=[
                                "batch_current_holder",
                                "batch_updated_at",
                            ]
                        )

                    transaction_results.append({
                        "chain_tx_id": previous_tx.chain_tx_id,
                        "batch_code": batch.batch_code,
                        "transaction_hash": previous_tx.chain_tx_hash,
                        "status": "CONFIRMED",
                        "block_number": previous_tx.chain_tx_block_number,
                    })

                    continue

                # Reuse an unfinished transaction when possible.
                if (
                    previous_tx
                    and previous_tx.chain_tx_status
                    == ChainTx.TransactionStatus.PENDING
                ):
                    chain_tx = previous_tx

                    if chain_tx.chain_tx_to_company_id != to_company.company_id:
                        return Response(
                            {
                                "detail": (
                                    f"Batch {batch.batch_code} has a "
                                    "pending transaction for another company."
                                )
                            },
                            status=status.HTTP_409_CONFLICT
                        )

                else:
                    # A failed transaction gets a new attempt.
                    from_company = batch.batch_current_holder

                    if from_company is None:
                        return Response(
                            {
                                "detail": (
                                    f"Batch {batch.batch_code} "
                                    "has no current holder."
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST
                        )

                    if from_company.company_id == to_company.company_id:
                        return Response(
                            {
                                "detail": (
                                    f"Batch {batch.batch_code} is already "
                                    "held by the buyer company. "
                                    "No custody transfer is needed."
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST
                        )

                    chain_tx = ChainTx.objects.create(
                        chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY,
                        chain_tx_batch=batch,
                        chain_tx_order=order,
                        chain_tx_from_company=from_company,
                        chain_tx_to_company=to_company,
                        chain_tx_status=ChainTx.TransactionStatus.PENDING,
                    )

                # Submit or check the existing blockchain transaction.
                result = send_custody_tx(chain_tx, order)

                transaction_results.append(result)

                # Update the holder ONLY after confirmation.
                if result["status"] == ChainTx.TransactionStatus.CONFIRMED:

                    batch.batch_current_holder = to_company

                    batch.save(
                        update_fields=[
                            "batch_current_holder",
                            "batch_updated_at",
                        ]
                    )

            # Check every batch transaction.
            all_confirmed = (
                len(transaction_results) == len(order_items)
                and all(
                    result["status"] == ChainTx.TransactionStatus.CONFIRMED
                    for result in transaction_results
                )
            )

            if not all_confirmed:

                has_failed = any(
                    result["status"] == ChainTx.TransactionStatus.FAILED
                    for result in transaction_results
                )

                current_status = (
                    "FAILED" if has_failed else "PENDING"
                )

                return Response(
                    {
                        "detail": (
                            "Sepolia custody transfer failed."
                            if has_failed
                            else "Sepolia custody transfer is pending confirmation."
                        ),
                        "order_id": order.order_id,
                        "order_status": order.order_status,
                        "blockchain_confirmed": False,
                        "transaction_status": current_status,
                        "custody_transfers": transaction_results,
                    },
                    status=status.HTTP_409_CONFLICT
                )

            # Only now mark the order as delivered.
            order.order_status = Order.OrderStatus.DELIVERED

            order.save(
                update_fields=[
                    "order_status",
                    "order_updated_at",
                ]
            )

            order_data = dict(OrderReadSerializer(order).data)

            # Return the blockchain confirmation details to frontend.
            last_transaction = transaction_results[-1]

            order_data.update({
                "blockchain_confirmed": True,
                "transaction_status": "CONFIRMED",
                "transaction_hash": last_transaction["transaction_hash"],
                "custody_transfer": {
                    "transaction_hash": last_transaction["transaction_hash"],
                    "status": "CONFIRMED",
                    "block_number": last_transaction["block_number"],
                },
                "custody_transfers": transaction_results,
            })

            return Response(
                order_data,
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