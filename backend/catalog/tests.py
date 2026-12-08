import hashlib
from decimal import Decimal
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from accounts.models import Company, User
from chain.models import ChainTx
from .models import Batch, Document, Product, ProductGrade
from .serializers import BatchSerializer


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
            grade_name="Fe 500",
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
        Product.objects.create(
            product_company=self.manufacturer,
            product_name="Discontinued steel",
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

    def test_batch_original_quantity_must_be_positive(self):
        serializer = BatchSerializer(
            data={
                'batch_code': 'PM-INVALID-QUANTITY',
                'batch_quantity': '0.00',
            },
        )

        self.assertFalse(serializer.is_valid())
        self.assertIn('batch_quantity', serializer.errors)

    def test_manufacturer_can_create_product_with_api_field_names(self):
        user = User.objects.create_user(
            username="product_manufacturer",
            email="product_manufacturer@example.test",
            password="StrongPass123!",
            role=User.Role.ADMIN,
            company=self.manufacturer,
        )
        self.client.force_authenticate(user=user)

        response = self.client.post(
            "/api/products/",
            {
                "product_name": "TMT Reinforcement Bar",
                "available_grades": [
                    {
                        "grade": "Fe500D",
                        "price_per_tonne": "61250.75",
                        "is_active": True,
                    },
                ],
                "product_price_per_tonne": 61250.75,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.data)
        product = Product.objects.get(product_name="TMT Reinforcement Bar")
        self.assertEqual(product.product_company, self.manufacturer)
        grade = product.grades.get()
        self.assertEqual(grade.grade_name, "Fe500D")
        self.assertEqual(grade.grade_price_per_tonne, Decimal("61250.75"))
        self.assertEqual(response.data["product_grade"], "Fe500D")
        self.assertEqual(response.data["product_price_per_tonne"], "61250.75")
        self.assertEqual(len(response.data["available_grades"]), 1)
        self.assertEqual(response.data["product_id"], product.product_id)
        self.assertEqual(
            response.data["product_company_name"],
            self.manufacturer.company_name,
        )

    def test_product_grades_keep_individual_prices_and_can_be_managed(self):
        user = User.objects.create_user(
            username="multi_grade_manufacturer",
            email="multi_grade_manufacturer@example.test",
            password="StrongPass123!",
            role=User.Role.ADMIN,
            company=self.manufacturer,
        )
        self.client.force_authenticate(user=user)
        response = self.client.post(
            "/api/products/",
            {
                "product_name": "Multi-grade steel",
                "available_grades": [
                    {
                        "grade": "Fe500",
                        "price_per_tonne": "50000.00",
                        "is_active": True,
                    },
                    {
                        "grade": "Fe500D",
                        "price_per_tonne": "52000.00",
                        "is_active": True,
                    },
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.data)
        product = Product.objects.get(product_name="Multi-grade steel")
        self.assertEqual(product.grades.count(), 2)
        self.assertEqual(
            product.grades.get(grade_name="Fe500D").grade_price_per_tonne,
            Decimal("52000.00"),
        )

        update = self.client.patch(
            f"/api/products/{product.product_id}/",
            {
                "available_grades": [
                    {
                        "grade": "Fe500",
                        "price_per_tonne": "50000.00",
                        "is_active": False,
                    },
                    {
                        "grade": "Fe500D",
                        "price_per_tonne": "52000.00",
                        "is_active": True,
                    },
                    {
                        "grade": "Fe600",
                        "price_per_tonne": "55000.00",
                        "is_active": True,
                    },
                ],
            },
            format="json",
        )

        self.assertEqual(update.status_code, 200, update.data)
        self.assertEqual(product.grades.count(), 3)
        product.refresh_from_db()
        self.assertFalse(product.grades.get(grade_name="Fe500").grade_is_active)
        self.assertTrue(product.grades.get(grade_name="Fe500D").grade_is_active)
        self.assertEqual(
            product.grades.get(grade_name="Fe600").grade_price_per_tonne,
            Decimal("55000.00"),
        )

    def test_manufacturer_dashboard_is_authenticated_and_company_scoped(self):
        response = self.client.get('/api/admin/dashboard/')
        self.assertIn(response.status_code, (401, 403))

        user = User.objects.create_user(
            username='dashboard_manufacturer',
            email='dashboard_manufacturer@example.test',
            password='StrongPass123!',
            role=User.Role.ADMIN,
            company=self.manufacturer,
        )
        self.client.force_authenticate(user=user)
        response = self.client.get('/api/admin/dashboard/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['total_products'], 1)
        self.assertEqual(response.data['registered_batches'], 1)
        self.assertEqual(response.data['total_orders'], 0)
        self.assertEqual(response.data['pending_orders'], 0)
        self.assertEqual(response.data['recent_orders'], [])

        buyer_company = Company.objects.create(
            company_name='Dashboard Buyer',
            company_type=Company.CompanyType.BUYER,
        )
        buyer = User.objects.create_user(
            username='dashboard_buyer',
            email='dashboard_buyer@example.test',
            password='StrongPass123!',
            role=User.Role.BUYER,
            company=buyer_company,
        )
        self.client.force_authenticate(user=buyer)
        self.assertEqual(self.client.get('/api/admin/dashboard/').status_code, 403)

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
        self.assertIn("transaction_hash", response.data["batch"])
        self.assertIn("custody_timeline", response.data["batch"])

    def test_missing_public_passport_returns_not_found(self):
        response = self.client.get("/api/passport/unknown-batch/")

        self.assertEqual(response.status_code, 404)

    @patch('catalog.views.register_batch_on_chain')
    def test_registration_metadata_is_persisted_and_returned_by_batch_list(
        self,
        register_batch_on_chain,
    ):
        user = User.objects.create_user(
            username='batch_registration_manufacturer',
            email='batch_registration_manufacturer@example.test',
            password='StrongPass123!',
            role=User.Role.ADMIN,
            company=self.manufacturer,
        )
        self.client.force_authenticate(user=user)
        register_batch_on_chain.return_value = '0x' + 'a' * 64
        certificate_contents = b'%PDF-1.4\ncertificate\n%%EOF\n'
        certificate_hash = '0x' + hashlib.sha256(certificate_contents).hexdigest()

        with TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                response = self.client.post(
                    '/api/batches/',
                    {
                        'batch_product': str(self.product.product_id),
                        'batch_code': 'PM-2026-005',
                        'batch_grade': 'Fe 500',
                        'batch_manufacturing_date': '2026-11-18',
                        'batch_quantity': '12.50',
                        'certificate': SimpleUploadedFile(
                            'certificate.pdf',
                            certificate_contents,
                            content_type='application/pdf',
                        ),
                    },
                    format='multipart',
                )

                self.assertEqual(response.status_code, 201, response.data)
                batch = Batch.objects.get(batch_code='PM-2026-005')
                self.assertEqual(batch.batch_grade.grade_name, 'Fe 500')
                self.assertEqual(str(batch.batch_quantity), '12.50')
                self.assertEqual(
                    batch.batch_manufacturing_date.isoformat(),
                    '2026-11-18',
                )
                self.assertEqual(
                    batch.documents.get().document_sha256,
                    certificate_hash[2:],
                )
                self.assertEqual(
                    batch.chain_transactions.get().chain_tx_status,
                    ChainTx.TransactionStatus.PENDING,
                )

                response_fields = response.data
                self.assertEqual(response_fields['product_name'], 'TMT steel bar')
                self.assertEqual(response_fields['manufacturer_name'], self.manufacturer.company_name)
                self.assertEqual(response_fields['steel_grade'], 'Fe 500')
                self.assertEqual(response_fields['certificate_hash'], certificate_hash)
                self.assertEqual(response_fields['tx_hash'], register_batch_on_chain.return_value)
                self.assertEqual(
                    response_fields['transaction_status'],
                    ChainTx.TransactionStatus.PENDING,
                )

                list_response = self.client.get('/api/batches/')

        self.assertEqual(list_response.status_code, 200)
        registered_batch = next(
            item
            for item in list_response.data
            if item['batch_code'] == 'PM-2026-005'
        )
        self.assertEqual(registered_batch['product_name'], 'TMT steel bar')
        self.assertEqual(registered_batch['manufacturer_name'], self.manufacturer.company_name)
        self.assertEqual(registered_batch['steel_grade'], 'Fe 500')
        self.assertEqual(registered_batch['batch_quantity'], '12.50')
        self.assertEqual(registered_batch['batch_available_quantity'], '12.50')
        self.assertEqual(
            registered_batch['batch_ordered_quantity'],
            Decimal('0.00'),
        )
        self.assertEqual(
            registered_batch['batch_manufacturing_date'],
            '2026-11-18',
        )
        self.assertEqual(registered_batch['certificate_hash'], certificate_hash)
        self.assertEqual(registered_batch['tx_hash'], register_batch_on_chain.return_value)
        self.assertEqual(
            registered_batch['transaction_status'],
            ChainTx.TransactionStatus.PENDING,
        )
        update_response = self.client.patch(
            f"/api/batches/{registered_batch['batch_id']}/",
            {'batch_grade': 'Fe 550'},
            format='json',
        )
        self.assertEqual(update_response.status_code, 200, update_response.data)
        batch.refresh_from_db()
        self.assertEqual(batch.batch_grade.grade_name, 'Fe 500')
        self.assertEqual(
            Batch.objects.filter(batch_code='PM-2026-005').count(),
            1,
        )
