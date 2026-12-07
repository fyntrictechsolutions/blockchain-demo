from django.contrib import admin
from .models import Product, ProductGrade, Batch, Document


class ProductGradeInline(admin.TabularInline):
    model = ProductGrade
    extra = 1
    min_num = 1
    validate_min = True


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = (
        "product_id",
        "product_name",
        "product_company",
        "product_is_active",
    )
    inlines = [ProductGradeInline]


admin.site.register(Batch)
admin.site.register(Document)