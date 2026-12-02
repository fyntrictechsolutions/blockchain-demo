from decimal import Decimal
from unittest.mock import patch

from django.urls import reverse
from rest_framework.test import APITestCase

from accounts.models import Company, User
from catalog.models import Batch, Product
from .models import ChainTx


class ChainTransactionAccessTests(APITestCase):
    def setUp(self):
        self.company = Company.objects.create(
            company_name='Transaction Manufacturer',
            company_type=Company.CompanyType.MANUFACTURER,
        )
        self.other_company = Company.objects.create(
            company_name='Other Manufacturer',
            company_type=Company.CompanyType.MANUFACTURER,
        )
        self.manufacturer = User.objects.create_user(
            username='transaction_manufacturer',
            email='transaction_manufacturer@example.test',
            password='StrongPass123!',
            role=User.Role.MANUFACTURER,
            company=self.company,
        )
        self.other_manufacturer = User.objects.create_user(
            username='other_manufacturer',
            email='other_manufacturer@example.test',
            password='StrongPass123!',
            role=User.Role.MANUFACTURER,
            company=self.other_company,
        )
        product = Product.objects.create(
            product_company=self.company,
            product_name='Transaction Steel',
            product_grade='Fe500',
            product_price_per_tonne=Decimal('50000.00'),
        )
        batch = Batch.objects.create(
            batch_code='CHAIN-BATCH-1',
            batch_product=product,
            batch_quantity=Decimal('5.00'),
            batch_current_holder=self.company,
        )
        self.transaction = ChainTx.objects.create(
            chain_tx_batch=batch,
            chain_tx_kind=ChainTx.TransactionType.REGISTER_BATCH,
            chain_tx_from_company=self.company,
            chain_tx_hash='0x' + '1' * 64,
        )
        self.owner = User.objects.create_superuser(
            username='transaction_owner',
            email='transaction_owner@example.test',
            password='StrongPass123!',
            role=User.Role.MANUFACTURER,
        )

    def test_manufacturer_transaction_history_is_company_scoped(self):
        endpoint = reverse('chain-transaction-list')
        self.client.force_authenticate(user=self.manufacturer)
        response = self.client.get(endpoint)

        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.data], [self.transaction.chain_tx_id])

        self.client.force_authenticate(user=self.other_manufacturer)
        self.assertEqual(self.client.get(endpoint).data, [])

    @patch('chain.views.check_transaction_receipt')
    def test_transaction_status_is_limited_to_associated_manufacturer_or_owner(
        self,
        check_receipt,
    ):
        check_receipt.return_value = {'status': 'CONFIRMED', 'block_number': 9}
        endpoint = f'/api/chain/transactions/{self.transaction.chain_tx_hash}/'

        self.client.force_authenticate(user=self.other_manufacturer)
        self.assertEqual(self.client.get(endpoint).status_code, 403)

        self.client.force_authenticate(user=self.manufacturer)
        self.assertEqual(self.client.get(endpoint).status_code, 200)

        self.client.force_authenticate(user=self.owner)
        self.assertEqual(self.client.get(endpoint).status_code, 200)
