from decimal import Decimal
from unittest.mock import patch

from django.db.models import F
from django.urls import reverse
from rest_framework.test import APITestCase

from accounts.models import Company, User
from catalog.models import Batch, Product, ProductGrade
from chain.models import ChainTx
from .models import Order, OrderItem


class OrderRoleAccessTests(APITestCase):
    def setUp(self):
        self.manufacturer_company = Company.objects.create(
            company_name='Manufacturer One',
            company_type=Company.CompanyType.MANUFACTURER,
        )
        self.other_manufacturer_company = Company.objects.create(
            company_name='Manufacturer Two',
            company_type=Company.CompanyType.MANUFACTURER,
        )
        self.buyer_company = Company.objects.create(
            company_name='Buyer One',
            company_type=Company.CompanyType.BUYER,
        )
        self.other_buyer_company = Company.objects.create(
            company_name='Buyer Two',
            company_type=Company.CompanyType.BUYER,
        )
        self.manufacturer = User.objects.create_user(
            username='manufacturer_one',
            email='manufacturer_one@example.test',
            password='StrongPass123!',
            role=User.Role.ADMIN,
            company=self.manufacturer_company,
        )
        self.other_manufacturer = User.objects.create_user(
            username='manufacturer_two',
            email='manufacturer_two@example.test',
            password='StrongPass123!',
            role=User.Role.ADMIN,
            company=self.other_manufacturer_company,
        )
        self.buyer = User.objects.create_user(
            username='buyer_one',
            email='buyer_one@example.test',
            password='StrongPass123!',
            role=User.Role.BUYER,
            company=self.buyer_company,
        )
        self.other_buyer = User.objects.create_user(
            username='buyer_two',
            email='buyer_two@example.test',
            password='StrongPass123!',
            role=User.Role.BUYER,
            company=self.other_buyer_company,
        )
        self.product = self.make_product(self.manufacturer_company, 'Product One')
        self.other_product = self.make_product(
            self.other_manufacturer_company,
            'Product Two',
        )
        self.batch = self.make_batch(self.product, 'BATCH-ONE')
        self.other_batch = self.make_batch(self.other_product, 'BATCH-TWO')
        self.buyer_order = self.make_order(self.buyer, self.batch)
        self.other_buyer_order = self.make_order(self.other_buyer, self.batch)
        self.other_company_order = self.make_order(self.buyer, self.other_batch)

    def make_product(self, company, name):
        product = Product.objects.create(
            product_company=company,
            product_name=name,
        )
        ProductGrade.objects.create(
            grade_product=product,
            grade_name='Fe500',
            grade_price_per_tonne=Decimal('50000.00'),
        )
        return product

    def make_batch(self, product, code):
        return Batch.objects.create(
            batch_code=code,
            batch_product=product,
            batch_grade=product.grades.get(grade_name='Fe500'),
            batch_quantity=Decimal('10.00'),
            batch_current_holder=product.product_company,
        )

    def make_order(self, buyer, batch):
        order = Order.objects.create(
            order_buyer_company=buyer.company,
            order_placed_by=buyer,
        )
        OrderItem.objects.create(
            order_item_order=order,
            order_item_batch=batch,
            order_item_quantity=Decimal('1.00'),
        )
        Batch.objects.filter(pk=batch.pk).update(
            batch_available_quantity=F('batch_available_quantity') - Decimal('1.00'),
        )
        return order

    def test_orders_require_login_and_buyers_only_see_their_own_orders(self):
        endpoint = reverse('order-list-create')
        self.assertIn(self.client.get(endpoint).status_code, (401, 403))

        self.client.force_authenticate(user=self.buyer)
        response = self.client.get(endpoint)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            {item['order_id'] for item in response.data},
            {self.buyer_order.order_id, self.other_company_order.order_id},
        )
        self.assertFalse(response.data[0]['can_deliver'])

    def test_manufacturers_see_only_orders_for_their_company_products(self):
        self.client.force_authenticate(user=self.manufacturer)
        response = self.client.get(reverse('order-list-create'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            {item['order_id'] for item in response.data},
            {self.buyer_order.order_id, self.other_buyer_order.order_id},
        )
        self.assertTrue(all(item['can_deliver'] for item in response.data))

        self.client.force_authenticate(user=self.other_manufacturer)
        other_response = self.client.get(reverse('order-list-create'))
        self.assertEqual(
            {item['order_id'] for item in other_response.data},
            {self.other_company_order.order_id},
        )

    def test_buyer_cannot_place_or_deliver_as_a_manufacturer(self):
        self.client.force_authenticate(user=self.buyer)
        place_response = self.client.post(
            reverse('order-list-create'),
            {'items': [{'batch': self.batch.batch_id, 'quantity': '2.00'}]},
            format='json',
        )
        deliver_response = self.client.post(
            reverse('order-deliver', args=[self.buyer_order.order_id]),
            {},
            format='json',
        )

        self.assertEqual(place_response.status_code, 201, place_response.data)
        self.assertEqual(deliver_response.status_code, 403)

    def test_order_reserves_stock_and_returns_the_purchased_quantity(self):
        batch = self.make_batch(self.product, 'BATCH-STOCK')
        batch.batch_quantity = Decimal('100.00')
        batch.batch_available_quantity = Decimal('100.00')
        batch.save()
        self.client.force_authenticate(user=self.buyer)

        first = self.client.post(
            reverse('order-list-create'),
            {'items': [{'batch': batch.pk, 'quantity': '40.00'}]},
            format='json',
        )
        self.assertEqual(first.status_code, 201, first.data)
        batch.refresh_from_db()
        self.assertEqual(batch.batch_quantity, Decimal('100.00'))
        self.assertEqual(batch.batch_available_quantity, Decimal('60.00'))
        self.assertEqual(first.data['items'][0]['order_item_quantity'], '40.00')

        second = self.client.post(
            reverse('order-list-create'),
            {'items': [{'batch': batch.pk, 'quantity': '30.00'}]},
            format='json',
        )
        self.assertEqual(second.status_code, 201, second.data)
        batch.refresh_from_db()
        self.assertEqual(batch.batch_available_quantity, Decimal('30.00'))

    def test_orders_require_an_explicit_batch_and_matching_product(self):
        self.client.force_authenticate(user=self.buyer)
        product_only = self.client.post(
            reverse('order-list-create'),
            {'items': [{'product': self.product.pk, 'quantity': '1.00'}]},
            format='json',
        )
        mismatched_product = self.client.post(
            reverse('order-list-create'),
            {
                'items': [{
                    'batch': self.batch.pk,
                    'product': self.other_product.pk,
                    'quantity': '1.00',
                }],
            },
            format='json',
        )

        self.assertEqual(product_only.status_code, 400)
        self.assertEqual(mismatched_product.status_code, 400)

    def test_duplicate_order_lines_cannot_oversell_a_batch(self):
        batch = self.make_batch(self.product, 'BATCH-AGGREGATE')
        batch.batch_quantity = Decimal('100.00')
        batch.batch_available_quantity = Decimal('100.00')
        batch.save()
        self.client.force_authenticate(user=self.buyer)

        response = self.client.post(
            reverse('order-list-create'),
            {
                'items': [
                    {'batch': batch.pk, 'quantity': '60.00'},
                    {'batch': batch.pk, 'quantity': '50.00'},
                ],
            },
            format='json',
        )

        self.assertEqual(response.status_code, 400, response.data)
        batch.refresh_from_db()
        self.assertEqual(batch.batch_available_quantity, Decimal('100.00'))
        self.assertFalse(Order.objects.filter(items__order_item_batch=batch).exists())

    def test_later_order_cannot_exceed_remaining_stock(self):
        batch = self.make_batch(self.product, 'BATCH-REMAINING')
        batch.batch_quantity = Decimal('100.00')
        batch.batch_available_quantity = Decimal('100.00')
        batch.save()
        self.client.force_authenticate(user=self.buyer)
        first = self.client.post(
            reverse('order-list-create'),
            {'items': [{'batch': batch.pk, 'quantity': '80.00'}]},
            format='json',
        )
        second = self.client.post(
            reverse('order-list-create'),
            {'items': [{'batch': batch.pk, 'quantity': '25.00'}]},
            format='json',
        )

        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(second.status_code, 400, second.data)
        batch.refresh_from_db()
        self.assertEqual(batch.batch_available_quantity, Decimal('20.00'))
        self.assertEqual(Order.objects.filter(items__order_item_batch=batch).count(), 1)

    def test_cancelling_order_restores_reserved_stock_only_once(self):
        batch = self.make_batch(self.product, 'BATCH-CANCEL')
        batch.batch_quantity = Decimal('100.00')
        batch.batch_available_quantity = Decimal('100.00')
        batch.save()
        self.client.force_authenticate(user=self.buyer)
        created = self.client.post(
            reverse('order-list-create'),
            {'items': [{'batch': batch.pk, 'quantity': '40.00'}]},
            format='json',
        )
        order_id = created.data['order_id']
        batch.refresh_from_db()
        self.assertEqual(batch.batch_available_quantity, Decimal('60.00'))

        endpoint = reverse('order-cancel', args=[order_id])
        cancelled = self.client.post(endpoint, {}, format='json')
        repeated = self.client.post(endpoint, {}, format='json')

        self.assertEqual(cancelled.status_code, 200, cancelled.data)
        self.assertEqual(cancelled.data['order_status'], Order.OrderStatus.CANCELLED)
        self.assertEqual(repeated.status_code, 200, repeated.data)
        batch.refresh_from_db()
        self.assertEqual(batch.batch_available_quantity, Decimal('100.00'))

    @patch('orders.views.wait_for_transaction_receipt')
    @patch('orders.views.transfer_custody_on_chain')
    def test_manufacturer_can_deliver_only_orders_for_its_products(
        self,
        transfer_on_chain,
        wait_for_receipt,
    ):
        transfer_on_chain.return_value = '0x' + 'a' * 64
        wait_for_receipt.return_value = {
            'status': 'CONFIRMED',
            'block_number': 101,
        }
        self.client.force_authenticate(user=self.manufacturer)
        self.batch.refresh_from_db()
        available_before_delivery = self.batch.batch_available_quantity

        denied = self.client.post(
            reverse('order-deliver', args=[self.other_company_order.order_id]),
            {},
            format='json',
        )
        delivered = self.client.post(
            reverse('order-deliver', args=[self.buyer_order.order_id]),
            {},
            format='json',
        )

        self.assertEqual(denied.status_code, 403)
        self.assertEqual(delivered.status_code, 200, delivered.data)
        self.assertEqual(
            Order.objects.get(pk=self.buyer_order.order_id).order_status,
            Order.OrderStatus.DELIVERED,
        )
        self.assertEqual(delivered.data['custody_transfer']['status'], 'CONFIRMED')
        self.batch.refresh_from_db()
        self.assertEqual(
            self.batch.batch_available_quantity,
            available_before_delivery,
        )
        transfer_on_chain.assert_called_once_with(
            batch_code='BATCH-ONE',
            from_party='Manufacturer One',
            to_party='Buyer One',
            order_id=self.buyer_order.order_id,
        )
        self.assertIs(type(transfer_on_chain.call_args.kwargs['order_id']), int)
        transaction_record = ChainTx.objects.get(chain_tx_order=self.buyer_order)
        self.assertEqual(transaction_record.chain_tx_hash, '0x' + 'a' * 64)
        self.assertEqual(transaction_record.chain_tx_status, ChainTx.TransactionStatus.CONFIRMED)
        self.assertEqual(transaction_record.chain_tx_block_number, 101)

        retry = self.client.post(
            reverse('order-deliver', args=[self.buyer_order.order_id]),
            {},
            format='json',
        )
        self.assertEqual(retry.status_code, 400)
        transfer_on_chain.assert_called_once()

    @patch('orders.views.wait_for_transaction_receipt')
    @patch('orders.views.transfer_custody_on_chain')
    def test_retry_reuses_pending_transfer_instead_of_submitting_duplicate(
        self,
        transfer_on_chain,
        wait_for_receipt,
    ):
        transfer_on_chain.return_value = '0x' + 'b' * 64
        wait_for_receipt.side_effect = [
            {'status': 'PENDING', 'block_number': None},
            {'status': 'FAILED', 'block_number': 202},
        ]
        self.client.force_authenticate(user=self.manufacturer)
        endpoint = reverse('order-deliver', args=[self.buyer_order.order_id])

        first_response = self.client.post(endpoint, {}, format='json')
        second_response = self.client.post(endpoint, {}, format='json')

        self.assertEqual(first_response.status_code, 400)
        self.assertEqual(second_response.status_code, 400)
        transfer_on_chain.assert_called_once()
        transaction_record = ChainTx.objects.get(chain_tx_order=self.buyer_order)
        self.assertEqual(transaction_record.chain_tx_hash, '0x' + 'b' * 64)
        self.assertEqual(transaction_record.chain_tx_status, ChainTx.TransactionStatus.FAILED)
        self.assertEqual(transaction_record.chain_tx_block_number, 202)
        self.assertEqual(
            Order.objects.get(pk=self.buyer_order.order_id).order_status,
            Order.OrderStatus.PLACED,
        )
