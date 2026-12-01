from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny
from django.shortcuts import get_object_or_404

from catalog.models import Batch

ETHERSCAN_TX_URL = "https://sepolia.etherscan.io/tx/"


class PassportView(APIView):
    # Public page: no login needed, and a wrong/expired token must not block it
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, batch_code):
        batch = get_object_or_404(
            Batch.objects.select_related(
                'batch_product__product_company', 'batch_current_holder'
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
                'sha256': doc.document_sha256,
                'uploaded_at': doc.document_uploaded_at,
            })

        # Custody / blockchain timeline, oldest first
        timeline = []
        for tx in batch.chain_transactions.all().order_by('chain_tx_created_at'):
            timeline.append({
                'kind': tx.chain_tx_kind,
                'from_company': tx.chain_tx_from_company.company_name if tx.chain_tx_from_company else None,
                'to_company': tx.chain_tx_to_company.company_name if tx.chain_tx_to_company else None,
                'order_id': tx.chain_tx_order_id,
                'tx_hash': tx.chain_tx_hash,
                'etherscan_url': (ETHERSCAN_TX_URL + tx.chain_tx_hash) if tx.chain_tx_hash else None,
                'status': tx.chain_tx_status,
                'block_number': tx.chain_tx_block_number,
                'created_at': tx.chain_tx_created_at,
            })

        data = {
            'batch_code': batch.batch_code,
            'product': {
                'name': batch.batch_product.product_name,
                'grade': batch.batch_product.product_grade,
            },
            'manufacturer': batch.batch_product.product_company.company_name,
            'quantity': batch.batch_quantity,
            'manufacturing_date': batch.batch_manufacturing_date,
            'current_holder': batch.batch_current_holder.company_name,
            'certificate': documents[0] if documents else None,   # latest certificate
            'documents': documents,
            'timeline': timeline,
        }
        return Response(data)