from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny
from django.shortcuts import get_object_or_404
from rest_framework.generics import ListAPIView
from .models import ChainTx
from .services import check_transaction_receipt
from catalog.models import Batch
from .serializers import ChainTxSerializer 
from accounts.permissions import IsAdmin  


ETHERSCAN_TX_URL = "https://sepolia.etherscan.io/tx/"


def with_0x(value):
    # The database stores the hash without 0x, the blockchain uses it with 0x
    if value and not value.startswith('0x'):
        return '0x' + value
    return value


class PassportView(APIView):
    # Public page: no login needed
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, batch_code):
        batch = get_object_or_404(
            Batch.objects.select_related(
                'batch_product__product_company',
                'batch_grade',
                'batch_current_holder'
            ).prefetch_related(
                'documents',
                'chain_transactions__chain_tx_from_company',
                'chain_transactions__chain_tx_to_company',
            ),
            batch_code=batch_code,
        )

        # Documents (certificate PDFs)
        documents = []

        for doc in batch.documents.all().order_by('-document_uploaded_at'):
            documents.append({
                'type': doc.document_type,
                'file_url': request.build_absolute_uri(doc.document_file.url),
                'sha256': with_0x(doc.document_sha256),
                'uploaded_at': doc.document_uploaded_at,
            })

        # Custody / blockchain timeline, oldest first
        timeline = []

        for tx in batch.chain_transactions.all().order_by('chain_tx_created_at'):
            timeline.append({
                'kind': tx.chain_tx_kind,
                'from_company': (
                    tx.chain_tx_from_company.company_name
                    if tx.chain_tx_from_company else None
                ),
                'to_company': (
                    tx.chain_tx_to_company.company_name
                    if tx.chain_tx_to_company else None
                ),
                'order_id': tx.chain_tx_order_id,
                'tx_hash': tx.chain_tx_hash,
                'etherscan_url': (
                    ETHERSCAN_TX_URL + tx.chain_tx_hash
                    if tx.chain_tx_hash else None
                ),
                'status': tx.chain_tx_status,
                'block_number': tx.chain_tx_block_number,
                'created_at': tx.chain_tx_created_at,
            })

        data = {
            'batch_code': batch.batch_code,
            'product': {
                'name': batch.batch_product.product_name,
                'grade': batch.batch_grade.grade_name if batch.batch_grade else None,
            },
            'manufacturer': batch.batch_product.product_company.company_name,
            'quantity': batch.batch_quantity,
            'manufacturing_date': batch.batch_manufacturing_date,
            'current_holder': batch.batch_current_holder.company_name,
            'certificate': documents[0] if documents else None,
            'documents': documents,
            'timeline': timeline,
        }

        return Response(data)


class TransactionStatusView(APIView):
    # Public transaction status lookup
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, tx_hash):

        chain_tx = get_object_or_404(
            ChainTx,
            chain_tx_hash=tx_hash
        )

        # If transaction is already completed, return stored status
        if chain_tx.chain_tx_status in [
            ChainTx.TransactionStatus.CONFIRMED,
            ChainTx.TransactionStatus.FAILED
        ]:
            return Response({
                'tx_hash': chain_tx.chain_tx_hash,
                'status': chain_tx.chain_tx_status,
                'block_number': chain_tx.chain_tx_block_number,
                'etherscan_url': ETHERSCAN_TX_URL + tx_hash
            })

        # Check the latest transaction status from blockchain
        try:
            receipt = check_transaction_receipt(tx_hash)
        except RuntimeError as exc:
            # Blockchain settings are missing or wrong
            return Response({'detail': str(exc)}, status=503)

        chain_tx.chain_tx_status = receipt['status']
        chain_tx.chain_tx_block_number = receipt['block_number']

        chain_tx.save(update_fields=[
            'chain_tx_status',
            'chain_tx_block_number'
        ])

        return Response({
            'tx_hash': chain_tx.chain_tx_hash,
            'status': chain_tx.chain_tx_status,
            'block_number': chain_tx.chain_tx_block_number,
            'etherscan_url': ETHERSCAN_TX_URL + tx_hash
        })


class ChainTransactionListView(ListAPIView):             
    # Admin only: the blockchain transactions of the admin's own company
    serializer_class = ChainTxSerializer                
    permission_classes = [IsAdmin]                       
    pagination_class = None  # the page expects a plain list   

    def get_queryset(self):                             
        company = self.request.user.company             
        if company is None:                              
            return ChainTx.objects.none()                
        return (                                         
            ChainTx.objects                             
            .filter(chain_tx_batch__batch_product__product_company=company)  
            .select_related('chain_tx_batch')           
            .order_by('-chain_tx_created_at')            
        )                
        

