from decimal import Decimal

from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import Company
from .models import Batch, Product


class PublicCatalogApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.manufacturer = Company.objects.create(
            company_name="Test Steel Manufacturer",
            company_type=Company.CompanyType.MANUFACTURER,
        )
        self.product = Product.objects.create(
            product_company=self.manufacturer,
            product_name="TMT steel bar",
            product_grade="Fe 500",
            product_price_per_tonne=Decimal("55000.00"),
            product_description="Registered TMT product",
        )
        self.batch = Batch.objects.create(
            batch_code="PM-2026-004",
            batch_product=self.product,
            batch_quantity=Decimal("12.50"),
            batch_current_holder=self.manufacturer,
        )

    def test_anonymous_visitors_can_read_catalog_and_batches(self):
        self.assertEqual(self.client.get("/api/products/").status_code, 200)
        self.assertEqual(self.client.get("/api/batches/").status_code, 200)

    def test_public_catalog_excludes_inactive_products(self):
        Product.objects.create(
            product_company=self.manufacturer,
            product_name="Discontinued steel",
            product_grade="Fe 415",
            product_price_per_tonne=Decimal("48000.00"),
            product_is_active=False,
        )

        response = self.client.get("/api/products/")
        products = response.data
        if isinstance(products, dict):
            products = products.get("results", products.get("products", []))

        self.assertEqual(len(products), 1)
        self.assertEqual(products[0]["product_name"], "TMT steel bar")

    def test_anonymous_visitors_cannot_write_catalog_data(self):
        response = self.client.post("/api/products/", {})
        self.assertIn(response.status_code, (401, 403))

    def test_public_passport_returns_real_batch_details(self):
        response = self.client.get("/api/passport/PM-2026-004/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["batch"]["batch_code"], "PM-2026-004")
        self.assertEqual(response.data["batch"]["product_name"], "TMT steel bar")
        self.assertEqual(response.data["batch"]["steel_grade"], "Fe 500")
        self.assertEqual(response.data["batch"]["quantity"], "12.50")
        self.assertEqual(
            response.data["batch"]["current_holder"],
            "Test Steel Manufacturer",
        )
        self.assertNotIn("transaction_hash", response.data["batch"])
        self.assertNotIn("custody_timeline", response.data)

    def test_missing_public_passport_returns_not_found(self):
        response = self.client.get("/api/passport/unknown-batch/")

        self.assertEqual(response.status_code, 404)
