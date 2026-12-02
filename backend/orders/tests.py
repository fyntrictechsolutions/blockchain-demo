from decimal import Decimal
from unittest.mock import patch

from django.urls import reverse
from rest_framework.test import APITestCase

from accounts.models import Company, User
from catalog.models import Batch, Product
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
            role=User.Role.MANUFACTURER,
            company=self.manufacturer_company,
        )
        self.other_manufacturer = User.objects.create_user(
            username='manufacturer_two',
            email='manufacturer_two@example.test',
            password='StrongPass123!',
            role=User.Role.MANUFACTURER,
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
        return Product.objects.create(
            product_company=company,
            product_name=name,
            product_grade='Fe500',
            product_price_per_tonne=Decimal('50000.00'),
        )

    def make_batch(self, product, code):
        return Batch.objects.create(
            batch_code=code,
            batch_product=product,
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
