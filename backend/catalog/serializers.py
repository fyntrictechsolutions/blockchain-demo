
from django.db import transaction
from rest_framework import serializers

from .models import Product, ProductGrade, Batch
from chain.models import ChainTx


ETHERSCAN_TX_URL = "https://sepolia.etherscan.io/tx/"


def with_0x(value):
    if value and not value.startswith("0x"):
        return "0x" + value
    return value


class ProductGradeSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(source="grade_id", read_only=True)

    name = serializers.CharField(
        source="grade_name",
        required=False,
    )

    price_per_tonne = serializers.DecimalField(
        source="grade_price_per_tonne",
        max_digits=10,
        decimal_places=2,
        required=False,
    )

    is_active = serializers.BooleanField(
        source="grade_is_active",
        required=False,
    )

    class Meta:
        model = ProductGrade
        fields = ["id", "name", "price_per_tonne", "is_active"]

    def to_internal_value(self, data):
        data = data.copy()

        if "name" not in data and "grade" in data:
            data["name"] = data["grade"]

        if "is_active" not in data and "active" in data:
            data["is_active"] = data["active"]

        return super().to_internal_value(data)

    def validate(self, attrs):
        if not attrs.get("grade_name"):
            raise serializers.ValidationError({
                "name": "This field is required."
            })

        return attrs


class ProductSerializer(serializers.ModelSerializer):
    batches = serializers.SerializerMethodField()

    grades = ProductGradeSerializer(
        many=True,
        required=False,
        allow_empty=False,
    )

    product_grade = serializers.CharField(
        write_only=True,
        required=False,
    )

    product_price_per_tonne = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        write_only=True,
        required=False,
    )

    class Meta:
        model = Product
        fields = "__all__"
        read_only_fields = ["product_company"]

    def to_internal_value(self, data):
        data = data.copy()

        if "grades" not in data and "available_grades" in data:
            data["grades"] = data["available_grades"]

        return super().to_internal_value(data)

    def validate_grades(self, grades):
        names = [
            grade["grade_name"].casefold()
            for grade in grades
        ]

        if len(names) != len(set(names)):
            raise serializers.ValidationError(
                "Grade names must be unique within a product."
            )

        return grades

    def validate(self, attrs):
        grades = attrs.get("grades")
        legacy_name = attrs.get("product_grade")
        legacy_price = attrs.get("product_price_per_tonne")

        if self.instance is None:
            if grades is None and (
                not legacy_name or legacy_price is None
            ):
                raise serializers.ValidationError({
                    "grades": "Provide at least one grade."
                })

            if grades is not None and legacy_price is None and any(
                "grade_price_per_tonne" not in grade
                for grade in grades
            ):
                raise serializers.ValidationError({
                    "grades": "Provide a price for each grade."
                })

        elif legacy_name is not None:
            raise serializers.ValidationError({
                "grades": "Use the grades list to update product grades."
            })

        return attrs

    @transaction.atomic
    def create(self, validated_data):
        grades_data = validated_data.pop("grades", None)
        legacy_name = validated_data.pop("product_grade", None)
        legacy_price = validated_data.pop(
            "product_price_per_tonne",
            None,
        )

        product = super().create(validated_data)

        if grades_data is None:
            grades_data = [{
                "grade_name": legacy_name.strip(),
                "grade_price_per_tonne": legacy_price,
            }]

        fallback_price = legacy_price or next(
            (
                grade["grade_price_per_tonne"]
                for grade in grades_data
                if "grade_price_per_tonne" in grade
            ),
            None,
        )

        for grade_data in grades_data:
            grade_data.setdefault(
                "grade_price_per_tonne",
                fallback_price,
            )

            ProductGrade.objects.create(
                grade_product=product,
                **grade_data,
            )

        return product

    @transaction.atomic
    def update(self, instance, validated_data):
        grades_data = validated_data.pop("grades", None)

        legacy_price = validated_data.pop(
            "product_price_per_tonne",
            None,
        )

        product = super().update(instance, validated_data)

        if grades_data is not None:
            existing = {
                grade.grade_name.casefold(): grade
                for grade in product.grades.all()
            }

            fallback_price = next(
                (
                    grade.grade_price_per_tonne
                    for grade in existing.values()
                ),
                None,
            )

            for data in grades_data:
                grade = existing.get(
                    data["grade_name"].casefold()
                )

                if grade:
                    for field, value in data.items():
                        setattr(grade, field, value)

                    grade.save()

                else:
                    data.setdefault(
                        "grade_price_per_tonne",
                        fallback_price,
                    )

                    if data.get("grade_price_per_tonne") is None:
                        raise serializers.ValidationError({
                            "grades": (
                                "A price is required to add the first grade."
                            )
                        })

                    ProductGrade.objects.create(
                        grade_product=product,
                        **data,
                    )

        if legacy_price is not None:
            first_active_grade = product.grades.filter(
                grade_is_active=True
            ).first()

            if not first_active_grade:
                raise serializers.ValidationError({
                    "product_price_per_tonne": (
                        "Activate at least one grade before updating the price."
                    )
                })

            first_active_grade.grade_price_per_tonne = legacy_price

            first_active_grade.save(
                update_fields=["grade_price_per_tonne"]
            )

        return product

    def to_representation(self, product):
        data = super().to_representation(product)

        active_grades = [
            grade
            for grade in product.grades.all()
            if grade.grade_is_active
        ]

        first_grade = active_grades[0] if active_grades else None

        data["product_grade"] = (
            first_grade.grade_name if first_grade else None
        )

        data["product_price_per_tonne"] = (
            str(first_grade.grade_price_per_tonne)
            if first_grade else None
        )

        return data

    def get_batches(self, product):
        result = []

        for batch in product.batches.all():
            documents = sorted(
                batch.documents.all(),
                key=lambda doc: doc.document_uploaded_at,
                reverse=True,
            )

            document = documents[0] if documents else None

            register_txs = sorted(
                [
                    tx
                    for tx in batch.chain_transactions.all()
                    if tx.chain_tx_kind
                    == ChainTx.TransactionType.REGISTER_BATCH
                ],
                key=lambda tx: tx.chain_tx_created_at,
                reverse=True,
            )

            register_tx = (
                register_txs[0] if register_txs else None
            )

            grade_name = (
                batch.batch_grade.grade_name
                if batch.batch_grade else None
            )

            result.append({
                "batch_id": batch.batch_id,
                "batch_code": batch.batch_code,
                "batch_grade": grade_name,
                "grade": grade_name,
                "quantity": batch.batch_quantity,
                "manufacturing_date": batch.batch_manufacturing_date,
                "current_holder": (
                    batch.batch_current_holder.company_name
                    if batch.batch_current_holder else None
                ),
                "certificate_hash": (
                    with_0x(document.document_sha256)
                    if document else None
                ),
                "tx_hash": (
                    register_tx.chain_tx_hash
                    if register_tx else None
                ),
                "tx_status": (
                    register_tx.chain_tx_status
                    if register_tx else None
                ),
                "etherscan_url": (
                    ETHERSCAN_TX_URL + register_tx.chain_tx_hash
                    if register_tx and register_tx.chain_tx_hash
                    else None
                ),
                "on_chain_verified": bool(
                    register_tx
                    and register_tx.chain_tx_status
                    == ChainTx.TransactionStatus.CONFIRMED
                ),
            })

        return result


class BatchSerializer(serializers.ModelSerializer):
    batch_grade = serializers.CharField()

    certificate_hash = serializers.SerializerMethodField()
    tx_hash = serializers.SerializerMethodField()
    tx_status = serializers.SerializerMethodField()
    blockchain_status = serializers.SerializerMethodField()
    etherscan_url = serializers.SerializerMethodField()
    on_chain_verified = serializers.SerializerMethodField()

    class Meta:
        model = Batch
        fields = "__all__"
        extra_kwargs = {
            "batch_current_holder": {"required": False},
        }

    def get_register_transaction(self, obj):
        return obj.chain_transactions.filter(
            chain_tx_kind=ChainTx.TransactionType.REGISTER_BATCH
        ).order_by("-chain_tx_created_at").first()

    def get_certificate_hash(self, obj):
        document = obj.documents.order_by(
            "-document_uploaded_at"
        ).first()

        if not document or not document.document_sha256:
            return None

        return with_0x(document.document_sha256)

    def get_tx_hash(self, obj):
        tx = self.get_register_transaction(obj)
        return tx.chain_tx_hash if tx else None

    def get_tx_status(self, obj):
        tx = self.get_register_transaction(obj)
        return tx.chain_tx_status if tx else None

    def get_blockchain_status(self, obj):
        return self.get_tx_status(obj)

    def get_etherscan_url(self, obj):
        tx_hash = self.get_tx_hash(obj)

        if not tx_hash:
            return None

        return ETHERSCAN_TX_URL + tx_hash

    def get_on_chain_verified(self, obj):
        return (
            self.get_tx_status(obj)
            == ChainTx.TransactionStatus.CONFIRMED
        )

    def validate(self, attrs):
        product = attrs.get("batch_product") or (
            self.instance.batch_product
            if self.instance else None
        )

        grade = attrs.get("batch_grade") or (
            self.instance.batch_grade
            if self.instance else None
        )

        if "batch_grade" in attrs:
            name = attrs["batch_grade"].strip()

            if product is not None:
                grade = product.grades.filter(
                    grade_name__iexact=name,
                    grade_is_active=True,
                ).first()

            if grade is None:
                raise serializers.ValidationError({
                    "batch_grade": (
                        f'"{name}" is not an active grade of this product.'
                    )
                })

            attrs["batch_grade"] = grade

        if (
            grade
            and product
            and grade.grade_product_id != product.product_id
        ):
            raise serializers.ValidationError({
                "batch_grade": (
                    "The grade must belong to the selected product."
                )
            })

        return attrs

    def to_representation(self, instance):
        data = super().to_representation(instance)

        data["batch_grade"] = (
            instance.batch_grade.grade_name
            if instance.batch_grade else None
        )

        return data
