from django.shortcuts import get_object_or_404
from rest_framework import viewsets, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from django.db import transaction
from rest_framework.exceptions import ValidationError

from accounts.models import User
from .models import Product, Batch, Document
from .serializers import ProductSerializer, BatchSerializer
from chain.models import ChainTx
from chain.services import hash_file, register_batch_on_chain
from accounts.permissions import IsManufacturerOrReadOnly


class ProductViewSet(viewsets.ModelViewSet):
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    permission_classes= [IsManufacturerOrReadOnly]

<<<<<<< Updated upstream
# to link new products to the logged-in admin’s company.
    def perform_create(self,serializer):
        company=self.request.user.company
        if company is None:
            raise ValidationError('Your account is not linked to a company.')
        serializer.save(product_company=company)
=======
    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user.is_authenticated and user.role == User.Role.ADMIN:
            return queryset
        return queryset.filter(product_is_active=True)
>>>>>>> Stashed changes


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
            ChainTx.objects.create(
                chain_tx_batch=batch,
                chain_tx_kind=ChainTx.TransactionType.REGISTER_BATCH,
                chain_tx_from_company=batch.batch_current_holder,
                chain_tx_hash=tx_hash,
                chain_tx_status=ChainTx.TransactionStatus.PENDING
            )

        # Return the created batch data PLUS the transaction hash to the frontend
        response_data = serializer.data
        response_data['tx_hash'] = tx_hash
        return Response(response_data, status=status.HTTP_201_CREATED)


class PublicPassportView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, batch_code):
        batch = get_object_or_404(
            Batch.objects.select_related(
                'batch_product__product_company',
                'batch_current_holder',
            ).prefetch_related('documents'),
            batch_code=batch_code,
        )
        document = batch.documents.order_by('-document_uploaded_at').first()
        certificate_url = ''
        if document and document.document_file:
            certificate_url = request.build_absolute_uri(
                document.document_file.url
            )

        product = batch.batch_product
        certificate_name = (
            document.document_file.name.rsplit('/', 1)[-1]
            if document and document.document_file
            else ''
        )
        certificate_hash = document.document_sha256 if document else ''

        return Response({
            'batch': {
                'batch_code': batch.batch_code,
                'product_name': product.product_name,
                'product_brand': product.product_company.company_name,
                'steel_grade': product.product_grade,
                'quantity': str(batch.batch_quantity),
                'manufacturing_date': (
                    batch.batch_manufacturing_date.isoformat()
                    if batch.batch_manufacturing_date
                    else ''
                ),
                'current_holder': batch.batch_current_holder.company_name,
                'registered_at': batch.batch_created_at.isoformat(),
                'certificate_name': certificate_name,
                'certificate_url': certificate_url,
                'certificate_hash': certificate_hash,
                'certificate': {
                    'name': certificate_name,
                    'url': certificate_url,
                    'sha256': certificate_hash,
                } if document else None,
            },
        })