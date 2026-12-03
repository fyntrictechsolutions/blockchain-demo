from django.db.models import Q
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import IsManufacturer, is_manufacturer_owner
from .models import ChainTx
from .services import check_transaction_receipt, normalize_transaction_hash


class ChainTransactionStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, tx_hash):
        try:
            normalized_hash = normalize_transaction_hash(tx_hash)
        except ValueError:
            return Response({'detail': 'Invalid transaction hash.'}, status=400)

        tx = ChainTx.objects.filter(
            Q(chain_tx_hash__iexact=normalized_hash)
            | Q(chain_tx_hash__iexact='0x' + normalized_hash)
        ).select_related(
            'chain_tx_batch__batch_product__product_company',
            'chain_tx_from_company',
            'chain_tx_to_company',
        ).first()
        if not tx:
            return Response({'detail': 'Transaction not found.'}, status=404)
        user = request.user
        associated_company_ids = {
            tx.chain_tx_batch.batch_product.product_company_id,
            getattr(tx.chain_tx_from_company, 'company_id', None),
            getattr(tx.chain_tx_to_company, 'company_id', None),
        }
        if not is_manufacturer_owner(user) and (
            user.role != User.Role.MANUFACTURER
            or user.company_id not in associated_company_ids
        ):
            return Response({'detail': 'Not authorized to view this transaction.'}, status=403)

        try:
            receipt = check_transaction_receipt(tx_hash)
        except RuntimeError as exc:
            return Response({'detail': str(exc)}, status=503)
        if receipt['status'] != ChainTx.TransactionStatus.PENDING and (
            tx.chain_tx_status != receipt['status']
            or tx.chain_tx_block_number != receipt['block_number']
        ):
            tx.chain_tx_status = receipt['status']
            tx.chain_tx_block_number = receipt['block_number']
            tx.save(update_fields=['chain_tx_status', 'chain_tx_block_number'])
        return Response({
            'tx_hash': tx_hash,
            'status': tx.chain_tx_status,
            'block_number': tx.chain_tx_block_number,
            'etherscan_url': f"https://sepolia.etherscan.io/tx/{tx_hash}",
        })


class ChainTransactionListView(APIView):
    permission_classes = [IsManufacturer]

    def get(self, request):
        transactions = ChainTx.objects.select_related(
            'chain_tx_batch',
            'chain_tx_batch__batch_product__product_company',
            'chain_tx_from_company',
            'chain_tx_to_company',
        ).order_by('-chain_tx_created_at')
        if not is_manufacturer_owner(request.user):
            company_id = request.user.company_id
            if company_id is None:
                return Response([])
            transactions = transactions.filter(
                Q(chain_tx_batch__batch_product__product_company_id=company_id)
                | Q(chain_tx_from_company_id=company_id)
                | Q(chain_tx_to_company_id=company_id)
            ).distinct()
        transactions = list(transactions)
        for tx in transactions:
            if tx.chain_tx_status != ChainTx.TransactionStatus.PENDING or not tx.chain_tx_hash:
                continue
            try:
                receipt = check_transaction_receipt(tx.chain_tx_hash)
            except RuntimeError as exc:
                return Response({'detail': str(exc)}, status=503)
            if receipt['status'] != ChainTx.TransactionStatus.PENDING:
                tx.chain_tx_status = receipt['status']
                tx.chain_tx_block_number = receipt['block_number']
                tx.save(update_fields=['chain_tx_status', 'chain_tx_block_number'])

        return Response([
            {
                'id': tx.chain_tx_id,
                'kind': tx.chain_tx_kind,
                'batch_code': tx.chain_tx_batch.batch_code,
                'transaction_hash': tx.chain_tx_hash,
                'status': tx.chain_tx_status,
                'block_number': tx.chain_tx_block_number,
                'created_at': tx.chain_tx_created_at,
                'from_company': (
                    tx.chain_tx_from_company.company_name
                    if tx.chain_tx_from_company else ''
                ),
                'to_company': (
                    tx.chain_tx_to_company.company_name
                    if tx.chain_tx_to_company else ''
                ),
            }
            for tx in transactions
        ])
