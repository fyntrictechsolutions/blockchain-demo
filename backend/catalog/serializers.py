from decimal import Decimal

from django.db import transaction
from django.db.models import Sum
from rest_framework import serializers
from .models import Batch, Product, ProductGrade


class ProductGradeSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(source='grade_id', read_only=True)
    grade = serializers.CharField(
        source='grade_name',
        required=True,
        allow_blank=False,
    )
    price_per_tonne = serializers.DecimalField(
        source='grade_price_per_tonne',
        max_digits=10,
        decimal_places=2,
        required=False,
    )
    is_active = serializers.BooleanField(
        source='grade_is_active',
        required=False,
    )

    class Meta:
        model = ProductGrade
        fields = ['id', 'grade', 'price_per_tonne', 'is_active']

    def to_internal_value(self, data):
        data = data.copy()
        if 'grade' not in data and 'name' in data:
            data['grade'] = data['name']
        if 'is_active' not in data and 'active' in data:
            data['is_active'] = data['active']
        return super().to_internal_value(data)


class ProductSerializer(serializers.ModelSerializer):
    product_company_name = serializers.CharField(
        source='product_company.company_name',
        read_only=True,
    )
    available_grades = ProductGradeSerializer(
        source='grades',
        many=True,
        required=False,
        allow_empty=False,
    )
    product_grade = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=False,
    )
    product_price_per_tonne = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        write_only=True,
        required=False,
    )

    class Meta:
        model = Product
        fields = '__all__'
        read_only_fields = ['product_company', 'product_company_name']

    def validate_available_grades(self, grades):
        names = [
            grade.get('grade_name', '').strip().casefold()
            for grade in grades
        ]
        if any(not name for name in names):
            raise serializers.ValidationError('A grade name cannot be empty.')
        if len(names) != len(set(names)):
            raise serializers.ValidationError(
                'Grade names must be unique within a product.'
            )
        return grades

    def validate(self, attrs):
        grades = attrs.get('grades')
        legacy_grade = attrs.get('product_grade')
        price = attrs.get('product_price_per_tonne')

        if grades is None and legacy_grade:
            attrs['grades'] = [{
                'grade_name': legacy_grade.strip(),
                'grade_is_active': True,
                **(
                    {'grade_price_per_tonne': price}
                    if price is not None
                    else {}
                ),
            }]
            grades = attrs['grades']

        if self.instance is None and not grades:
            raise serializers.ValidationError({
                'available_grades': 'Provide at least one product grade.',
            })

        if self.instance is None and grades:
            if price is None and any(
                'grade_price_per_tonne' not in grade
                for grade in grades
            ):
                raise serializers.ValidationError({
                    'product_price_per_tonne': 'A price is required.',
                })

        return attrs

    @transaction.atomic
    def create(self, validated_data):
        grades_data = validated_data.pop('grades', None)
        legacy_grade = validated_data.pop('product_grade', None)
        product_price = validated_data.pop('product_price_per_tonne', None)

        if grades_data is None and legacy_grade:
            grades_data = [{
                'grade_name': legacy_grade.strip(),
                'grade_is_active': True,
            }]

        product = Product.objects.create(**validated_data)
        fallback_price = product_price
        if fallback_price is None and grades_data:
            fallback_price = next(
                (
                    grade.get('grade_price_per_tonne')
                    for grade in grades_data
                    if grade.get('grade_price_per_tonne') is not None
                ),
                None,
            )

        for grade_data in grades_data or []:
            grade_data = dict(grade_data)
            grade_data.setdefault('grade_is_active', True)
            grade_data.setdefault('grade_price_per_tonne', fallback_price)
            if grade_data.get('grade_price_per_tonne') is None:
                raise serializers.ValidationError({
                    'available_grades': 'A price is required for every grade.',
                })
            ProductGrade.objects.create(
                grade_product=product,
                **grade_data,
            )
        return product

    @transaction.atomic
    def update(self, instance, validated_data):
        grades_data = validated_data.pop('grades', None)
        validated_data.pop('product_grade', None)
        product_price = validated_data.pop('product_price_per_tonne', None)
        product = super().update(instance, validated_data)

        existing_grades = {
            grade.grade_name.casefold(): grade
            for grade in product.grades.all()
        }
        fallback_price = product_price
        if fallback_price is None and existing_grades:
            fallback_price = next(iter(existing_grades.values())).grade_price_per_tonne

        if grades_data is not None:
            for grade_data in grades_data:
                grade_data = dict(grade_data)
                grade_name = grade_data['grade_name']
                grade = existing_grades.get(grade_name.casefold())
                if grade is None:
                    grade_data.setdefault('grade_price_per_tonne', fallback_price)
                    if grade_data.get('grade_price_per_tonne') is None:
                        raise serializers.ValidationError({
                            'available_grades': 'A price is required for a new grade.',
                        })
                    ProductGrade.objects.create(
                        grade_product=product,
                        **grade_data,
                    )
                    continue

                for field, value in grade_data.items():
                    setattr(grade, field, value)
                if product_price is not None:
                    grade.grade_price_per_tonne = product_price
                grade.save()
        elif product_price is not None:
            product.grades.update(grade_price_per_tonne=product_price)

        return product

    def to_representation(self, product):
        data = super().to_representation(product)
        first_active_grade = next(
            (grade for grade in product.grades.all() if grade.grade_is_active),
            None,
        )
        data['product_grade'] = (
            first_active_grade.grade_name if first_active_grade else None
        )
        data['product_price_per_tonne'] = (
            str(first_active_grade.grade_price_per_tonne)
            if first_active_grade else None
        )
        return data


class BatchSerializer(serializers.ModelSerializer):
    batch_grade = serializers.CharField(
        source='batch_grade.grade_name',
        read_only=True,
    )
    product_name = serializers.CharField(
        source='batch_product.product_name',
        read_only=True,
    )
    manufacturer_name = serializers.CharField(
        source='batch_product.product_company.company_name',
        read_only=True,
    )
    steel_grade = serializers.SerializerMethodField()
    certificate_hash = serializers.SerializerMethodField()
    tx_hash = serializers.SerializerMethodField()
    transaction_status = serializers.SerializerMethodField()
    batch_ordered_quantity = serializers.SerializerMethodField()

    class Meta:
        model = Batch
        fields = '__all__'
        read_only_fields = [
            'batch_product',
            'batch_current_holder',
            'product_name',
            'manufacturer_name',
            'steel_grade',
            'certificate_hash',
            'tx_hash',
            'transaction_status',
            'batch_available_quantity',
            'batch_ordered_quantity',
        ]

    def get_extra_kwargs(self):
        extra_kwargs = super().get_extra_kwargs()
        if self.instance is not None:
            extra_kwargs.setdefault('batch_grade', {})['read_only'] = True
            extra_kwargs.setdefault('batch_quantity', {})['read_only'] = True
        return extra_kwargs

    def validate_batch_quantity(self, value):
        if value <= Decimal('0.00'):
            raise serializers.ValidationError(
                'Original batch quantity must be greater than zero.'
            )
        return value

    def get_steel_grade(self, batch):
        return batch.batch_grade.grade_name

    def get_certificate_hash(self, batch):
        document = max(
            batch.documents.all(),
            key=lambda item: item.document_uploaded_at,
            default=None,
        )
        if not document or not document.document_sha256:
            return ''
        if document.document_sha256.startswith('0x'):
            return document.document_sha256
        return '0x' + document.document_sha256

    def _get_registration_transaction(self, batch):
        return max(
            (
                transaction
                for transaction in batch.chain_transactions.all()
                if transaction.chain_tx_kind == 'REGISTER_BATCH'
            ),
            key=lambda transaction: transaction.chain_tx_created_at,
            default=None,
        )

    def get_tx_hash(self, batch):
        transaction = self._get_registration_transaction(batch)
        return transaction.chain_tx_hash if transaction else ''

    def get_transaction_status(self, batch):
        transaction = self._get_registration_transaction(batch)
        return transaction.chain_tx_status if transaction else ''

    def get_batch_ordered_quantity(self, batch):
        ordered_quantity = getattr(batch, '_batch_ordered_quantity', None)
        if ordered_quantity is None:
            ordered_quantity = batch.order_items.exclude(
                order_item_order__order_status='CANCELLED',
            ).aggregate(total=Sum('order_item_quantity'))['total']
        return ordered_quantity or Decimal('0.00')