from unittest.mock import patch

from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Company, PhoneOTP, User


class RegistrationFlowTests(APITestCase):
    def register(self, role, username, phone_number, company_id=None):
        data = {
            'username': username,
            'password': 'StrongPass123!',
            'email': f'{username}@example.test',
            'phone_number': phone_number,
            'role': role,
            'company_name': f'{username} Company',
        }
        if company_id is not None:
            data['company'] = company_id
        return self.client.post(
            reverse('register'),
            data,
            format='json',
        )

    def test_buyer_and_manufacturer_can_register_and_password_login(self):
        cases = (
            (User.Role.BUYER, 'buyer_user', '+15551234567'),
            (User.Role.ADMIN, 'manufacturer_user', '+15551234568'),
        )

        for role, username, phone_number in cases:
            with self.subTest(role=role):
                response = self.register(role, username, phone_number)

                self.assertEqual(response.status_code, 201, response.data)
                self.assertEqual(response.data['role'], role)
                user = User.objects.get(username=username)
                self.assertEqual(user.phone_number, phone_number)
                self.assertEqual(
                    user.company.company_type,
                    Company.CompanyType.BUYER
                    if role == User.Role.BUYER
                    else Company.CompanyType.MANUFACTURER,
                )

                login_response = self.client.post(
                    reverse('token_obtain_pair'),
                    {'username': username, 'password': 'StrongPass123!'},
                    format='json',
                )
                self.assertEqual(login_response.status_code, 200, login_response.data)
                self.assertIn('access', login_response.data)
                self.assertIn('refresh', login_response.data)
                self.assertEqual(login_response.data['user']['role'], role)

    def test_phone_number_is_required_valid_and_unique(self):
        response = self.client.post(
            reverse('register'),
            {
                'username': 'missing_phone',
                'password': 'StrongPass123!',
                'email': 'missing_phone@example.test',
                'role': User.Role.BUYER,
                'company_name': 'Missing Phone Company',
            },
            format='json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('phone_number', response.data)

        invalid_response = self.register(
            User.Role.BUYER,
            'invalid_phone',
            'not-a-phone',
        )
        self.assertEqual(invalid_response.status_code, 400)
        self.assertIn('phone_number', invalid_response.data)

        self.assertEqual(
            self.register(User.Role.BUYER, 'first_phone', '+15551234569').status_code,
            201,
        )
        duplicate_response = self.register(
            User.Role.ADMIN,
            'duplicate_phone',
            '+15551234569',
        )
        self.assertEqual(duplicate_response.status_code, 400)
        self.assertIn('already registered', str(duplicate_response.data['phone_number']))

    def test_admin_registration_creates_a_manufacturer_company(self):
        response = self.register('ADMIN', 'public_admin', '+15551234570')

        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['role'], User.Role.ADMIN)
        self.assertEqual(
            User.objects.get(username='public_admin').company.company_type,
            Company.CompanyType.MANUFACTURER,
        )

    def test_registration_creates_a_new_company_and_never_grants_owner_flags(self):
        existing_company = Company.objects.create(
            company_name='first_company_user Company',
            company_type=Company.CompanyType.MANUFACTURER,
        )

        first = self.register(
            User.Role.ADMIN,
            'first_company_user',
            '+15551234572',
            company_id=existing_company.company_id,
        )
        second = self.register(User.Role.ADMIN, 'second_company_user', '+15551234573')

        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(second.status_code, 201, second.data)
        first_user = User.objects.get(username='first_company_user')
        second_user = User.objects.get(username='second_company_user')
        self.assertNotEqual(first_user.company_id, existing_company.company_id)
        self.assertNotEqual(first_user.company_id, second_user.company_id)
        self.assertFalse(first_user.is_staff)
        self.assertFalse(first_user.is_superuser)

    def test_only_manufacturer_owner_can_access_user_directory(self):
        manufacturer_response = self.register(
            User.Role.ADMIN,
            'regular_manufacturer',
            '+15551234574',
        )
        self.assertEqual(manufacturer_response.status_code, 201)
        regular_manufacturer = User.objects.get(username='regular_manufacturer')
        self.client.force_authenticate(user=regular_manufacturer)
        self.assertEqual(self.client.get(reverse('user-directory')).status_code, 403)

        owner = User.objects.create_superuser(
            username='manufacturer_owner',
            email='owner@example.test',
            password='StrongPass123!',
            role=User.Role.ADMIN,
        )
        self.client.force_authenticate(user=owner)
        response = self.client.get(reverse('user-directory'))

        self.assertEqual(response.status_code, 200)
        self.assertTrue(any(user['username'] == owner.username for user in response.data))
        self.assertNotIn('password', response.data[0])
        self.assertNotIn('is_superuser', response.data[0])

        regular_user = User.objects.get(username='regular_manufacturer')
        status_url = reverse('user-status', args=[regular_user.pk])
        update_response = self.client.patch(
            status_url,
            {'is_active': False, 'role': User.Role.BUYER},
            format='json',
        )
        regular_user.refresh_from_db()
        self.assertEqual(update_response.status_code, 200, update_response.data)
        self.assertFalse(regular_user.is_active)
        self.assertEqual(regular_user.role, User.Role.ADMIN)

        self.assertEqual(
            self.client.patch(
                reverse('user-status', args=[owner.pk]),
                {'is_active': False},
                format='json',
            ).status_code,
            404,
        )

    def test_django_admin_is_not_available_to_buyer_accounts(self):
        buyer_admin = User.objects.create_superuser(
            username='legacy_buyer_admin',
            email='legacy_buyer_admin@example.test',
            password='StrongPass123!',
            role=User.Role.BUYER,
        )
        self.client.force_login(buyer_admin)
        buyer_response = self.client.get('/admin/')
        self.assertEqual(buyer_response.status_code, 302)

        manufacturer_owner = User.objects.create_superuser(
            username='manufacturer_admin_owner',
            email='manufacturer_admin_owner@example.test',
            password='StrongPass123!',
            role=User.Role.ADMIN,
        )
        self.client.force_login(manufacturer_owner)
        manufacturer_response = self.client.get('/admin/')
        self.assertEqual(manufacturer_response.status_code, 200)

    def test_django_admin_login_persists_for_legacy_admin_superuser(self):
        admin_user = User.objects.create_superuser(
            username='legacy_admin_login',
            email='legacy_admin_login@example.test',
            password='StrongPass123!',
            role='ADMIN',
        )

        response = self.client.post(
            '/admin/login/',
            {
                'username': admin_user.username,
                'password': 'StrongPass123!',
                'next': '/admin/',
            },
            follow=True,
        )

        self.assertEqual(self.client.session.get('_auth_user_id'), str(admin_user.pk))
        self.assertEqual(response.request['PATH_INFO'], '/admin/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get('/admin/').status_code, 200)

    def test_phone_otp_login_remains_available(self):
        user = User.objects.create_user(
            username='otp_user',
            email='otp_user@example.test',
            password='StrongPass123!',
            phone_number='+15551234571',
        )

        with patch('accounts.views.send_otp') as send_otp:
            send_response = self.client.post(
                reverse('otp_send'),
                {'phone_number': user.phone_number},
                format='json',
            )

        self.assertEqual(send_response.status_code, 200)
        send_otp.assert_called_once()
        otp_code = send_otp.call_args.args[1]
        verify_response = self.client.post(
            reverse('otp_verify'),
            {'phone_number': user.phone_number, 'otp': otp_code},
            format='json',
        )
        self.assertEqual(verify_response.status_code, 200, verify_response.data)
        self.assertIn('access', verify_response.data)
        self.assertTrue(
            PhoneOTP.objects.filter(phone_number=user.phone_number, is_used=True).exists()
        )

    def test_cors_preflight_allows_both_local_frontend_origins(self):
        for origin in ('http://localhost:3000', 'http://127.0.0.1:3000'):
            with self.subTest(origin=origin):
                response = self.client.options(
                    reverse('register'),
                    HTTP_ORIGIN=origin,
                    HTTP_ACCESS_CONTROL_REQUEST_METHOD='POST',
                    HTTP_ACCESS_CONTROL_REQUEST_HEADERS='content-type,authorization',
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(
                    response['Access-Control-Allow-Origin'],
                    origin,
                )
                self.assertIn('POST', response['Access-Control-Allow-Methods'])
                self.assertIn('content-type', response['Access-Control-Allow-Headers'])
                self.assertIn('authorization', response['Access-Control-Allow-Headers'])
