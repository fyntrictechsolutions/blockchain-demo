from rest_framework import viewsets, status
from rest_framework.response import Response
from django.db import transaction
from rest_framework.exceptions import ValidationError
from accounts.models import User
from .models import Product, Batch, Document
from .serializers import ProductSerializer, BatchSerializer
from chain.models import ChainTx
from chain.services import hash_file, register_batch_on_chain, wait_for_transaction_receipt
from accounts.permissions import IsManufacturerOrReadOnly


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
        queryset = super().get_queryset()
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

        # 2. Check if a certificate file was uploaded in the form
        pdf_file = request.FILES.get('certificate') or request.FILES.get('document_file')

        # 3. Perform database operations safely together (like @Transactional in Java)
        with transaction.atomic():
            # Save the Batch in the database
            batch = serializer.save()

            doc_hash = None

            # If a certificate PDF was provided, hash it and save in Document table
            if pdf_file:
                doc_hash = hash_file(pdf_file)
                Document.objects.create(
                    document_batch=batch,
                    document_file=pdf_file,
                    document_sha256=doc_hash
                )

            # Call our chain service to get the transaction hash
            tx_hash = register_batch_on_chain(
                batch_code=batch.batch_code,
                doc_hash=doc_hash if doc_hash else "0x0"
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

        # Return the created batch data PLUS the transaction hash to the frontend
        response_data = serializer.data
        response_data['tx_hash'] = tx_hash
        return Response(response_data, status=status.HTTP_201_CREATED)