import shutil
import tempfile
from decimal import Decimal
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from accounts.models import Company, User
from chain.models import ChainTx
from .models import Batch, Product, ProductGrade


def results_of(data):
    # The list endpoints may or may not be paginated
    if isinstance(data, dict):
        return data.get("results", data.get("products", []))
    return data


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
            product_description="Registered TMT product",
        )
        self.grade = ProductGrade.objects.create(
            grade_product=self.product,
            grade_name="Fe500",
            grade_price_per_tonne=Decimal("55000.00"),
        )
        self.batch = Batch.objects.create(
            batch_code="PM-2026-004",
            batch_product=self.product,
            batch_grade=self.grade,
            batch_quantity=Decimal("12.50"),
            batch_current_holder=self.manufacturer,
        )

    def test_anonymous_visitors_can_read_catalog_and_batches(self):
        self.assertEqual(self.client.get("/api/products/").status_code, 200)
        self.assertEqual(self.client.get("/api/batches/").status_code, 200)

    def test_public_catalog_excludes_inactive_products(self):
        inactive = Product.objects.create(
            product_company=self.manufacturer,
            product_name="Discontinued steel",
            product_is_active=False,
        )
        ProductGrade.objects.create(
            grade_product=inactive,
            grade_name="Fe415",
            grade_price_per_tonne=Decimal("48000.00"),
        )

        products = results_of(self.client.get("/api/products/").data)

        self.assertEqual(len(products), 1)
        self.assertEqual(products[0]["product_name"], "TMT steel bar")

    def test_product_lists_its_grades_and_keeps_old_keys(self):
        ProductGrade.objects.create(
            grade_product=self.product,
            grade_name="Fe550D",
            grade_price_per_tonne=Decimal("57000.00"),
        )

        product = results_of(self.client.get("/api/products/").data)[0]

        names = sorted(grade["name"] for grade in product["grades"])
        self.assertEqual(names, ["Fe500", "Fe550D"])
        # Old single-grade keys still come from the first active grade
        self.assertEqual(product["product_grade"], "Fe500")
        self.assertEqual(product["product_price_per_tonne"], "55000.00")

    def test_anonymous_visitors_cannot_write_catalog_data(self):
        response = self.client.post("/api/products/", {})
        self.assertIn(response.status_code, (401, 403))

    def test_public_passport_returns_real_batch_details(self):
        response = self.client.get("/api/passport/PM-2026-004/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["batch_code"], "PM-2026-004")
        self.assertEqual(response.data["product"]["name"], "TMT steel bar")
        self.assertEqual(response.data["product"]["grade"], "Fe500")
        self.assertEqual(response.data["quantity"], Decimal("12.50"))
        self.assertEqual(
            response.data["current_holder"],
            "Test Steel Manufacturer",
        )
        self.assertIsNone(response.data["certificate"])
        self.assertEqual(response.data["timeline"], [])

    def test_missing_public_passport_returns_not_found(self):
        response = self.client.get("/api/passport/unknown-batch/")

        self.assertEqual(response.status_code, 404)


class AdminCatalogWriteTests(TestCase):
    def setUp(self):
        self.media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)

        self.company = Company.objects.create(
            company_name="Test Steel Manufacturer",
            company_type=Company.CompanyType.MANUFACTURER,
        )
        self.admin = User.objects.create_user(
            username="test_admin",
            email="admin@test.com",
            password="Test@12345",
            role=User.Role.ADMIN,
            company=self.company,
        )
        self.client = APIClient()
        self.client.force_authenticate(self.admin)

        self.product = Product.objects.create(
            product_company=self.company,
            product_name="TMT Bars 12 mm",
        )
        ProductGrade.objects.create(
            grade_product=self.product,
            grade_name="Fe500D",
            grade_price_per_tonne=Decimal("58500.00"),
        )

    def _batch_data(self, grade="Fe500D"):
        return {
            "batch_product": self.product.pk,
            "batch_code": "PM-2026-100",
            "batch_grade": grade,
            "batch_quantity": "25",
            "batch_manufacturing_date": "2026-12-05",
            "certificate": SimpleUploadedFile(
                "cert.pdf", b"%PDF-1.4 test certificate",
                content_type="application/pdf",
            ),
        }

    def test_admin_creates_product_with_one_grade(self):
        response = self.client.post("/api/products/", {
            "product_name": "TMT Bars 8 mm",
            "product_description": "8 mm bars",
            "product_grade": "Fe500D",
            "product_price_per_tonne": "58000",
        })

        self.assertEqual(response.status_code, 201)
        product = Product.objects.get(product_name="TMT Bars 8 mm")
        self.assertEqual(product.product_company, self.company)
        self.assertEqual(product.grades.count(), 1)
        self.assertEqual(product.grades.first().grade_name, "Fe500D")

    def test_admin_creates_product_with_multiple_grades(self):
        response = self.client.post("/api/products/", {
            "product_name": "TMT Bars 10 mm",
            "product_description": "10 mm bars",
            "product_price_per_tonne": "58000",
            "available_grades": [
                {"grade": "Fe500", "is_active": True},
                {"grade": "Fe550D", "is_active": True},
            ],
        }, format="json")

        self.assertEqual(response.status_code, 201, response.data)
        product = Product.objects.get(product_name="TMT Bars 10 mm")
        self.assertEqual(
            list(product.grades.values_list("grade_name", flat=True)),
            ["Fe500", "Fe550D"],
        )
        self.assertEqual(
            set(product.grades.values_list("grade_price_per_tonne", flat=True)),
            {Decimal("58000.00")},
        )

    def test_admin_can_add_grade_using_existing_frontend_payload(self):
        response = self.client.patch(
            f"/api/products/{self.product.pk}/",
            {
                "available_grades": [
                    {"id": "Fe500D", "grade": "Fe500D", "is_active": True},
                    {"id": "Fe550", "grade": "Fe550", "is_active": True},
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.data)
        added_grade = self.product.grades.get(grade_name="Fe550")
        self.assertEqual(
            added_grade.grade_price_per_tonne,
            Decimal("58500.00"),
        )

    def test_product_without_a_grade_is_rejected(self):
        response = self.client.post("/api/products/", {
            "product_name": "No grade product",
            "product_description": "x",
        })

        self.assertEqual(response.status_code, 400)

    @override_settings(MEDIA_ROOT="")
    def test_admin_registers_batch_with_a_valid_grade(self):
        with override_settings(MEDIA_ROOT=self.media), \
                patch("catalog.views.register_batch_on_chain",
                      return_value="0x" + "ab" * 32), \
                patch("catalog.views.wait_for_transaction_receipt",
                      return_value={"status": ChainTx.TransactionStatus.CONFIRMED,
                                    "block_number": 1}):
            response = self.client.post(
                "/api/batches/", self._batch_data(), format="multipart"
            )

        self.assertEqual(response.status_code, 201)
        batch = Batch.objects.get(batch_code="PM-2026-100")
        self.assertEqual(batch.batch_grade.grade_name, "Fe500D")
        self.assertEqual(batch.batch_current_holder, self.company)
        self.assertEqual(response.data["batch_grade"], "Fe500D")

    def test_batch_with_unknown_grade_is_rejected(self):
        with override_settings(MEDIA_ROOT=self.media):
            response = self.client.post(
                "/api/batches/", self._batch_data(grade="Fe999"),
                format="multipart",
            )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(Batch.objects.filter(batch_code="PM-2026-100").exists())

    def test_batch_grade_must_belong_to_selected_product(self):
        other_product = Product.objects.create(
            product_company=self.company,
            product_name="Other TMT Bars",
        )
        ProductGrade.objects.create(
            grade_product=other_product,
            grade_name="Fe550D",
            grade_price_per_tonne=Decimal("58000.00"),
        )
        data = self._batch_data()
        data["batch_product"] = other_product.pk

        response = self.client.post(
            "/api/batches/", data, format="multipart"
        )

        self.assertEqual(response.status_code, 400)