import hashlib
import os
from orders.models import Order
from django.core.files.base import ContentFile
from django.shortcuts import get_object_or_404
from rest_framework import viewsets, status
from rest_framework.response import Response
from rest_framework.views import APIView
from django.db import transaction
from rest_framework.exceptions import ValidationError, APIException
from accounts.models import User
from .models import Product, Batch, Document
from .serializers import ProductSerializer, BatchSerializer
from chain.models import ChainTx
from chain.services import hash_file, register_batch_on_chain, wait_for_transaction_receipt
from accounts.permissions import IsManufacturerOrReadOnly, IsAdmin

ETHERSCAN_TX_URL = "https://sepolia.etherscan.io/tx/"
MAX_PDF_SIZE = 10 * 1024 * 1024  # 10 MB


class BlockchainError(APIException):
    status_code = 502
    default_detail = 'The blockchain request failed.'
    default_code = 'blockchain_error'


class ProductViewSet(viewsets.ModelViewSet):
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    permission_classes = [IsManufacturerOrReadOnly]

    # to link new products to the logged-in admin's company.
    def perform_create(self, serializer):
        company = self.request.user.company
        if company is None:
            raise ValidationError('Your account is not linked to a company.')
        serializer.save(product_company=company)

    def get_queryset(self):
        # Preload batches, documents and transactions for the batches list
        queryset = super().get_queryset().prefetch_related(
            'grades',
            'batches__batch_current_holder',
            'batches__batch_grade',
            'batches__documents',
            'batches__chain_transactions',
        )
        user = self.request.user
        if user.is_authenticated and user.role == User.Role.ADMIN:
            return queryset
        return queryset.filter(product_is_active=True)


class BatchViewSet(viewsets.ModelViewSet):
    queryset = Batch.objects.all()
    serializer_class = BatchSerializer
    permission_classes = [IsManufacturerOrReadOnly]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user.is_authenticated and user.role == User.Role.ADMIN:
            return queryset
        return queryset.filter(batch_product__product_is_active=True)

    def create(self, request, *args, **kwargs):
        # 1. Validate batch fields using our existing BatchSerializer
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        company = request.user.company
        if company is None:
            raise ValidationError('Your account is not linked to a company.')

        # 2. The certificate PDF is required
        pdf_file = request.FILES.get('certificate') or request.FILES.get('document_file')
        if not pdf_file:
            raise ValidationError({'certificate': 'A PDF certificate is required.'})
        if not pdf_file.name.lower().endswith('.pdf'):
            raise ValidationError({'certificate': 'The certificate must be a PDF file.'})
        if pdf_file.size == 0 or pdf_file.size > MAX_PDF_SIZE:
            raise ValidationError({'certificate': 'The PDF must not be empty and must be 10 MB or smaller.'})

        # 3. Perform database operations safely together (like @Transactional in Java)
        with transaction.atomic():
            # Save the Batch in the database
            if 'batch_current_holder' in serializer.validated_data:
                batch = serializer.save()
            else:
                batch = serializer.save(batch_current_holder=company)

            # Hash with 0x (66 characters) is for the blockchain
            doc_hash = hash_file(pdf_file)

            # The database column holds 64 characters, so we store it without 0x
            Document.objects.create(
                document_batch=batch,
                document_file=pdf_file,
                document_sha256=doc_hash[2:]
            )

            # Call our chain service to get the transaction hash
            try:
                tx_hash = register_batch_on_chain(
                    batch_code=batch.batch_code,
                    doc_hash=doc_hash
                )
            except Exception as exc:
                # Raising here rolls back the batch and the document
                raise BlockchainError(
                    f'Could not register the batch on the blockchain: {exc}'
                )

            # Record the transaction in the ChainTx table
            chain_tx = ChainTx.objects.create(
                chain_tx_batch=batch,
                chain_tx_kind=ChainTx.TransactionType.REGISTER_BATCH,
                chain_tx_from_company=batch.batch_current_holder,
                chain_tx_hash=tx_hash,
                chain_tx_status=ChainTx.TransactionStatus.PENDING
            )

        # 4. After the database is saved, wait for the blockchain confirmation
        try:
            receipt = wait_for_transaction_receipt(tx_hash)
            chain_tx.chain_tx_status = receipt['status']
            chain_tx.chain_tx_block_number = receipt['block_number']
        except Exception as exc:
            print(f"[BLOCKCHAIN] Could not check receipt for batch {batch.batch_code}: {exc}")
            chain_tx.chain_tx_status = ChainTx.TransactionStatus.FAILED
        chain_tx.save(update_fields=['chain_tx_status', 'chain_tx_block_number'])

        # Return the created batch data PLUS the blockchain details to the frontend
        response_data = serializer.data
        response_data['certificate_hash'] = doc_hash
        response_data['tx_hash'] = tx_hash
        response_data['transaction_status'] = chain_tx.chain_tx_status
        response_data['etherscan_url'] = ETHERSCAN_TX_URL + tx_hash
        return Response(response_data, status=status.HTTP_201_CREATED)


class TamperCertificateView(APIView):
    # Demo only: an admin replaces the stored certificate file.
    # The hash on the blockchain does not change, so the passport turns red.
    permission_classes = [IsAdmin]

    def post(self, request, batch_code):
        batch = get_object_or_404(Batch, batch_code=batch_code)
        if not batch.batch_is_test:
            return Response(
                {'detail': 'Only batches marked as test batches can be tampered with.'},
                status=status.HTTP_403_FORBIDDEN
            )
        document = batch.documents.order_by('-document_uploaded_at').first()
        if document is None:
            return Response(
                {'detail': 'This batch has no stored certificate.'},
                status=status.HTTP_404_NOT_FOUND
            )

        original_hash = document.document_sha256
        if original_hash and not original_hash.startswith('0x'):
            original_hash = '0x' + original_hash

        new_file = request.FILES.get('certificate')

        if new_file:
            # Admin uploaded a different PDF
            if not new_file.name.lower().endswith('.pdf'):
                return Response(
                    {'detail': 'The replacement must be a PDF file.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            if new_file.size == 0 or new_file.size > MAX_PDF_SIZE:
                return Response(
                    {'detail': 'The PDF must not be empty and must be 10 MB or smaller.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            content = new_file.read()
        else:
            # No upload: add a few bytes to the stored PDF.
            # It still opens normally, but its hash changes.
            document.document_file.open('rb')
            try:
                content = document.document_file.read()
            finally:
                document.document_file.close()
            content += b"\n% tampered for demo\n"

        # Replace the stored file. document_sha256 is NOT updated on purpose.
        old_name = os.path.basename(document.document_file.name)
        document.document_file.delete(save=False)
        document.document_file.save(old_name, ContentFile(content), save=True)

        new_hash = '0x' + hashlib.sha256(content).hexdigest()

        return Response({
            'batch_code': batch.batch_code,
            'modified': True,
            'original_hash': original_hash,
            'new_file_hash': new_hash,
            'blockchain_hash_unchanged': True,
            'file_url': request.build_absolute_uri(document.document_file.url),
        })

class AdminDashboardView(APIView):
  permission_classes=[IsAdmin]
  def get(self, request):                                      
        return Response({                                       
            'total_products': Product.objects.count(),            
            'registered_batches': Batch.objects.count(),         
            'orders': Order.objects.count(),                    
            'blockchain_transactions': ChainTx.objects.count(),   
        })     