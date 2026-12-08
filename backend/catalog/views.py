import logging
from decimal import Decimal

from django.db import transaction
from django.db.models import DecimalField, Q, Sum, Value
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import (
    IsManufacturer,
    IsManufacturerOrReadOnly,
    is_manufacturer_owner,
)
from chain.models import ChainTx
from chain.services import (
    hash_file,
    register_batch_on_chain,
)
from orders.models import Order
from orders.serializers import OrderReadSerializer
from .models import Batch, Document, Product
from .serializers import BatchSerializer, ProductSerializer


logger = logging.getLogger(__name__)


def validate_certificate_upload(pdf_file):
    if not pdf_file:
        raise ValidationError({'certificate': 'A PDF certificate is required.'})
    if not pdf_file.name.lower().endswith('.pdf'):
        raise ValidationError({'certificate': 'The certificate must be a PDF.'})
    if pdf_file.size == 0 or pdf_file.size > 10 * 1024 * 1024:
        raise ValidationError({
            'certificate': 'The PDF must be non-empty and no larger than 10 MB.',
        })
    if pdf_file.read(5) != b'%PDF-':
        pdf_file.seek(0)
        raise ValidationError({
            'certificate': 'The uploaded file does not contain a valid PDF signature.',
        })
    pdf_file.seek(0)


class ProductViewSet(viewsets.ModelViewSet):
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    permission_classes = [IsManufacturerOrReadOnly]

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user.is_authenticated and user.role == User.Role.ADMIN:
            if is_manufacturer_owner(user):
                return queryset
            if user.company_id:
                return queryset.filter(product_company_id=user.company_id)
            return queryset.none()
        return queryset.filter(product_is_active=True)

    def perform_create(self, serializer):
        user = self.request.user
        if (
            user.role != User.Role.ADMIN
            or user.company is None
            or user.company.company_type != 'MANUFACTURER'
        ):
            raise ValidationError('A manufacturer company is required.')
        serializer.save(product_company=user.company)

    def perform_update(self, serializer):
        product = self.get_object()
        user = self.request.user
        if not is_manufacturer_owner(user) and product.product_company_id != user.company_id:
            raise ValidationError("You cannot modify another manufacturer's product.")
        serializer.save()

    def perform_destroy(self, instance):
        user = self.request.user
        if not is_manufacturer_owner(user) and instance.product_company_id != user.company_id:
            raise ValidationError("You cannot modify another manufacturer's product.")
        instance.product_is_active = False
        instance.save(update_fields=['product_is_active', 'product_updated_at'])


class BatchViewSet(viewsets.ModelViewSet):
    queryset = Batch.objects.all()
    serializer_class = BatchSerializer
    permission_classes = [IsManufacturerOrReadOnly]

    def get_queryset(self):
        queryset = super().get_queryset().select_related(
            'batch_product__product_company',
            'batch_current_holder',
            'batch_grade',
        ).prefetch_related(
            'documents',
            'chain_transactions',
        ).annotate(
            _batch_ordered_quantity=Coalesce(
                Sum(
                    'order_items__order_item_quantity',
                    filter=~Q(
                        order_items__order_item_order__order_status='CANCELLED',
                    ),
                ),
                Value(Decimal('0.00')),
                output_field=DecimalField(max_digits=12, decimal_places=2),
            ),
        )
        user = self.request.user
        if user.is_authenticated and user.role == User.Role.ADMIN:
            if is_manufacturer_owner(user):
                return queryset
            if user.company_id:
                return queryset.filter(batch_product__product_company_id=user.company_id)
            return queryset.none()
        return queryset.filter(batch_product__product_is_active=True)

    def create(self, request, *args, **kwargs):
        user = request.user
        if user.role != User.Role.ADMIN:
            raise ValidationError('Only manufacturers can register batches.')
        if (
            user.company is None or user.company.company_type != 'MANUFACTURER'
        ):
            raise ValidationError('Manufacturer account is not linked to a manufacturer company.')

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        pdf_file = request.FILES.get('certificate') or request.FILES.get('document_file')
        validate_certificate_upload(pdf_file)

        product_id = request.data.get('batch_product') or request.data.get('product')
        product = get_object_or_404(Product, pk=product_id)
        if not product.product_is_active:
            raise ValidationError({'batch_product': 'Archived products cannot receive new batches.'})
        if not is_manufacturer_owner(user) and product.product_company_id != user.company_id:
            raise ValidationError("You cannot register a batch for another manufacturer's product.")

        batch_grade_name = str(request.data.get('batch_grade', '')).strip()
        if not batch_grade_name:
            raise ValidationError({'batch_grade': 'A steel grade is required.'})
        batch_grade = product.grades.filter(
            grade_name__iexact=batch_grade_name,
            grade_is_active=True,
        ).first()
        if batch_grade is None:
            raise ValidationError({
                'batch_grade': 'Select a grade available for the chosen product.',
            })

        with transaction.atomic():
            batch = Batch.objects.create(
                batch_code=serializer.validated_data['batch_code'],
                batch_product=product,
                batch_quantity=serializer.validated_data['batch_quantity'],
                batch_available_quantity=serializer.validated_data['batch_quantity'],
                batch_grade=batch_grade,
                batch_current_holder=product.product_company,
                batch_manufacturing_date=serializer.validated_data.get('batch_manufacturing_date'),
                batch_is_test=serializer.validated_data.get('batch_is_test', False),
            )
            doc_hash = hash_file(pdf_file)
            Document.objects.create(
                document_batch=batch,
                document_file=pdf_file,
                document_sha256=doc_hash[2:],
            )
            chain_tx = ChainTx.objects.create(
                chain_tx_batch=batch,
                chain_tx_kind=ChainTx.TransactionType.REGISTER_BATCH,
                chain_tx_from_company=batch.batch_current_holder,
                chain_tx_status=ChainTx.TransactionStatus.PENDING,
            )

        try:
            tx_hash = register_batch_on_chain(
                batch_code=batch.batch_code,
                doc_hash=doc_hash,
            )
        except RuntimeError as exc:
            chain_tx.chain_tx_status = ChainTx.TransactionStatus.FAILED
            chain_tx.save(update_fields=['chain_tx_status'])
            logger.error(
                "Blockchain submission failed for ChainTx %s (%s).",
                chain_tx.pk,
                type(exc).__name__,
            )
            return Response(
                {
                    'detail': (
                        'The batch and certificate were saved, but blockchain '
                        'submission failed. Check the transaction log before retrying.'
                    ),
                    'batch_code': batch.batch_code,
                    'transaction_status': chain_tx.chain_tx_status,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        chain_tx.chain_tx_hash = tx_hash
        chain_tx.save(update_fields=['chain_tx_hash'])

        response_data = BatchSerializer(batch, context={'request': request}).data
        response_data.update({
            'certificate_hash': doc_hash,
            'tx_hash': tx_hash,
            'transaction_status': chain_tx.chain_tx_status,
        })
        return Response(response_data, status=status.HTTP_201_CREATED)


class TamperTestCertificateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, batch_code):
        user = request.user
        if not is_manufacturer_owner(user):
            return Response({'detail': 'Manufacturer owner access is required.'}, status=status.HTTP_403_FORBIDDEN)

        batch = get_object_or_404(Batch, batch_code=batch_code)
        if not batch.batch_is_test:
            return Response(
                {'detail': 'Only batches marked as test batches can be modified.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        pdf_file = request.FILES.get('certificate')
        try:
            validate_certificate_upload(pdf_file)
        except ValidationError as exc:
            return Response({'detail': exc.detail}, status=status.HTTP_400_BAD_REQUEST)

        document = batch.documents.order_by('-document_uploaded_at').first()
        if not document:
            return Response({'detail': 'This test batch has no stored certificate.'}, status=status.HTTP_404_NOT_FOUND)
        original_hash = document.document_sha256
        document.document_file.delete(save=False)
        document.document_file = pdf_file
        document.save(update_fields=['document_file', 'document_uploaded_at'])
        return Response({
            'batch_code': batch.batch_code,
            'modified': True,
            'original_hash': '0x' + original_hash if not original_hash.startswith('0x') else original_hash,
            'new_file_hash': hash_file(pdf_file),
            'blockchain_hash_unchanged': True,
        })


class ManufacturerDashboardView(APIView):
    permission_classes = [IsManufacturer]

    def get(self, request):
        user = request.user
        products = Product.objects.all()
        batches = Batch.objects.all()
        orders = Order.objects.all()
        transactions = ChainTx.objects.all()

        if not is_manufacturer_owner(user):
            company_id = user.company_id
            if company_id is None:
                return Response({
                    'total_products': 0,
                    'registered_batches': 0,
                    'orders': 0,
                    'total_orders': 0,
                    'pending_orders': 0,
                    'recent_orders': [],
                    'blockchain_transactions': 0,
                })
            products = products.filter(product_company_id=company_id)
            batches = batches.filter(batch_product__product_company_id=company_id)
            orders = orders.filter(
                items__order_item_batch__batch_product__product_company_id=company_id
            ).distinct()
            transactions = transactions.filter(
                Q(chain_tx_batch__batch_product__product_company_id=company_id)
                | Q(chain_tx_from_company_id=company_id)
                | Q(chain_tx_to_company_id=company_id)
            ).distinct()

        order_count = orders.count()
        recent_orders = orders.select_related(
            'order_buyer_company',
            'order_placed_by',
        ).prefetch_related(
            'items__order_item_batch__batch_product__product_company',
        ).order_by('-order_created_at')[:5]

        return Response({
            'total_products': products.count(),
            'registered_batches': batches.count(),
            'orders': order_count,
            'total_orders': order_count,
            'pending_orders': orders.filter(
                order_status=Order.OrderStatus.PLACED,
            ).count(),
            'recent_orders': OrderReadSerializer(
                recent_orders,
                many=True,
                context={'request': request},
            ).data,
            'blockchain_transactions': transactions.count(),
        })


class PublicPassportView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, batch_code):
        batch = get_object_or_404(
            Batch.objects.select_related(
                'batch_product__product_company',
                'batch_current_holder',
                'batch_grade',
            ).prefetch_related('documents', 'chain_transactions'),
            batch_code=batch_code,
        )
        document = batch.documents.order_by('-document_uploaded_at').first()
        certificate_url = (
            request.build_absolute_uri(document.document_file.url)
            if document and document.document_file else ''
        )
        certificate_name = (
            document.document_file.name.rsplit('/', 1)[-1]
            if document and document.document_file else ''
        )
        product = batch.batch_product
        registration_tx = batch.chain_transactions.filter(
            chain_tx_kind=ChainTx.TransactionType.REGISTER_BATCH
        ).order_by('-chain_tx_created_at').first()
        custody_transactions = batch.chain_transactions.filter(
            chain_tx_kind=ChainTx.TransactionType.TRANSFER_CUSTODY
        ).select_related('chain_tx_from_company', 'chain_tx_to_company').order_by('chain_tx_created_at')

        timeline = []
        for tx in custody_transactions:
            timeline.append({
                'id': tx.chain_tx_id,
                'from_party': tx.chain_tx_from_company.company_name if tx.chain_tx_from_company else '',
                'to_party': tx.chain_tx_to_company.company_name if tx.chain_tx_to_company else '',
                'timestamp': tx.chain_tx_created_at.isoformat(),
                'action': 'Custody transfer',
                'tx_hash': tx.chain_tx_hash,
                'status': tx.chain_tx_status,
            })

        transactions = []
        for tx in batch.chain_transactions.select_related(
            'chain_tx_from_company', 'chain_tx_to_company'
        ).order_by('chain_tx_created_at'):
            transactions.append({
                'kind': tx.chain_tx_kind,
                'hash': tx.chain_tx_hash,
                'status': tx.chain_tx_status,
                'block_number': tx.chain_tx_block_number,
                'created_at': tx.chain_tx_created_at.isoformat(),
                'etherscan_url': (
                    f"https://sepolia.etherscan.io/tx/{tx.chain_tx_hash}"
                    if tx.chain_tx_hash else ''
                ),
            })

        certificate_hash = document.document_sha256 if document else ''
        if certificate_hash and not certificate_hash.startswith('0x'):
            certificate_hash = '0x' + certificate_hash

        return Response({
            'batch': {
                'batch_code': batch.batch_code,
                'product_name': product.product_name,
                'manufacturer_name': product.product_company.company_name,
                'steel_grade': batch.batch_grade.grade_name,
                'quantity': str(batch.batch_quantity),
                'manufacturing_date': batch.batch_manufacturing_date.isoformat() if batch.batch_manufacturing_date else '',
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
                'transaction_hash': registration_tx.chain_tx_hash if registration_tx else '',
                'transaction_status': registration_tx.chain_tx_status if registration_tx else '',
                'custody_timeline': timeline,
                'transactions': transactions,
                'manufacturer': {
                    'name': product.product_company.company_name,
                    'address': product.product_company.company_address,
                },
            },
        })
