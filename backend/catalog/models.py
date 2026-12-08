
from django.db import models
from django.db.models import F, Q
from accounts.models import Company


class Product(models.Model):

    product_id = models.AutoField(primary_key=True)

    product_company = models.ForeignKey(
        Company,
        on_delete=models.PROTECT,
        related_name='products'
    )

    product_name = models.CharField(max_length=255)

    product_description = models.TextField(blank=True)
    product_is_active = models.BooleanField(default=True)

    product_created_at = models.DateTimeField(auto_now_add=True)
    product_updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.product_name


class ProductGrade(models.Model):
    grade_id = models.AutoField(primary_key=True)

    grade_product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='grades',
    )

    grade_name = models.CharField(max_length=50)
    grade_price_per_tonne = models.DecimalField(max_digits=10, decimal_places=2)
    grade_is_active = models.BooleanField(default=True)

    grade_created_at = models.DateTimeField(auto_now_add=True)
    grade_updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['grade_id']
        constraints = [
            models.UniqueConstraint(
                fields=['grade_product', 'grade_name'],
                name='unique_grade_per_product',
            ),
        ]

    def __str__(self):
        return f'{self.grade_product.product_name} - {self.grade_name}'


class Batch(models.Model):

    batch_id = models.AutoField(primary_key=True)

    batch_code = models.CharField(
        max_length=100,
        unique=True
    )

    batch_product = models.ForeignKey(
        Product,
        on_delete=models.PROTECT,
        related_name='batches'
    )

    batch_grade = models.ForeignKey(
        ProductGrade,
        on_delete=models.PROTECT,
        related_name='batches',
    )

    batch_quantity = models.DecimalField(
        max_digits=12,
        decimal_places=2
    )

    batch_available_quantity = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=None,
    )

    batch_current_holder = models.ForeignKey(
        Company,
        on_delete=models.PROTECT,
        related_name='held_batches'
    )

    batch_manufacturing_date = models.DateField(
        null=True,
        blank=True
    )
    batch_is_test = models.BooleanField(default=False)

    batch_created_at = models.DateTimeField(auto_now_add=True)
    batch_updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(batch_available_quantity__gte=0)
                    & Q(batch_available_quantity__lte=F('batch_quantity'))
                ),
                name='batch_available_within_original',
            ),
        ]

    def save(self, *args, **kwargs):
        if self._state.adding and self.batch_available_quantity is None:
            self.batch_available_quantity = self.batch_quantity
        super().save(*args, **kwargs)

    def __str__(self):
        return self.batch_code


class Document(models.Model):

    class DocumentType(models.TextChoices):
        TEST_CERTIFICATE = 'TEST_CERTIFICATE', 'Test Certificate'

    document_id = models.AutoField(primary_key=True)

    document_batch = models.ForeignKey(
        Batch,
        on_delete=models.CASCADE,
        related_name='documents'
    )

    document_file = models.FileField(
        upload_to='batch_certificates/'
    )

    document_sha256 = models.CharField(
        max_length=64,
        blank=True
    )

    document_type = models.CharField(
        max_length=30,
        choices=DocumentType.choices,
        default=DocumentType.TEST_CERTIFICATE
    )

    document_uploaded_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.document_type} - {self.document_batch.batch_code}"
