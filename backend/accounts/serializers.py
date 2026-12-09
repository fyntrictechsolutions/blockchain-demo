import os

from django.contrib.auth.hashers import check_password
from django.contrib.auth.tokens import default_token_generator
from django.db import transaction
from django.utils import timezone
from django.utils.encoding import force_str
from django.utils.http import urlsafe_base64_decode
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from rest_framework import serializers
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import RefreshToken

from .models import User, Company, PhoneOTP

MAX_OTP_ATTEMPTS = 5


def clean_phone(value):
    return ''.join(value.split())


def user_payload(user):
    return {
        'id': user.id,
        'username': user.username,
        'email': user.email,
        'role': user.role,
        'company_name': (
            user.company.company_name
            if user.company
            else None
        ),
    }


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)
    phone_number = serializers.CharField(
        max_length=20,
        required=True,
        allow_null=False,
        allow_blank=False
    )
    # Typed by the buyer; we create the Company from it
    company_name = serializers.CharField(write_only=True, max_length=255)

    class Meta:
        model = User
        fields = ['username', 'password', 'email', 'phone_number', 'role', 'company_name']

    def validate_phone_number(self, value):
        value = clean_phone(value)
        if not value:
            raise serializers.ValidationError('Phone number is required')
        if User.objects.filter(phone_number=value).exists():
            raise serializers.ValidationError('This phone number is already registered.')
        return value

    def validate_role(self, value):
        if value != User.Role.BUYER:
            raise serializers.ValidationError('Only buyer accounts can be created through registration.')
        return value

    def create(self, validated_data):
        company_name = validated_data.pop('company_name').strip()

        # Company and user are saved together, or not at all
        with transaction.atomic():
            company = Company.objects.create(
                company_name=company_name,
                company_type=Company.CompanyType.BUYER,
            )
            return User.objects.create_user(company=company, **validated_data)


class UserSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(
        source='company.company_name',
        read_only=True,
        allow_null=True
    )

    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'email',
            'role',
            'company',
            'company_name',
        ]
        read_only_fields = fields

class EmailOrUsernameTokenSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        identifier = attrs.get(self.username_field)
        if identifier and '@' in identifier:
            user = User.objects.filter(email__iexact=identifier).first()
            if user:
                attrs[self.username_field] = user.get_username()

        data = super().validate(attrs)          # access and refresh
        data['user'] = user_payload(self.user)  # self.user is set by super()
        return data


class ForgotPasswordSerializer(serializers.Serializer):
    email = serializers.EmailField()


class ResetPasswordSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate(self, attrs):
        try:
            user_id = force_str(urlsafe_base64_decode(attrs['uid']))
            user = User.objects.get(pk=user_id)
        except (ValueError, TypeError, OverflowError, User.DoesNotExist):
            raise serializers.ValidationError('Invalid or expired reset link.')

        if not default_token_generator.check_token(user, attrs['token']):
            raise serializers.ValidationError('Invalid or expired reset link.')

        attrs['user'] = user
        return attrs

    def save(self, **kwargs):
        user = self.validated_data['user']
        user.set_password(self.validated_data['new_password'])
        user.save()
        return user


class ChangePasswordSerializer(serializers.Serializer):
    currentPassword = serializers.CharField(write_only=True)
    newPassword = serializers.CharField(write_only=True, min_length=8)

    def validate_currentPassword(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError('Old password is wrong.')
        return value

    def save(self, **kwargs):
        user = self.context['request'].user
        user.set_password(self.validated_data['newPassword'])
        user.save()
        return user


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()

    def save(self, **kwargs):
        try:
            refresh = RefreshToken(self.validated_data['refresh'])

            user_id = refresh.get(api_settings.USER_ID_CLAIM)

            if str(user_id) != str(self.context['request'].user.pk):
                raise serializers.ValidationError(
                    {'refresh': 'This token does not belong to you.'}
                )

            refresh.blacklist()

        except TokenError:
            raise serializers.ValidationError(
                {'refresh': 'Token is invalid or already expired.'}
            )


class SendOTPSerializer(serializers.Serializer):
    phone_number = serializers.CharField(max_length=20)

    def validate_phone_number(self, value):
        return clean_phone(value)


class VerifyOTPSerializer(serializers.Serializer):
    phone_number = serializers.CharField(max_length=20)
    otp = serializers.CharField(max_length=6)

    def validate(self, attrs):
        phone = clean_phone(attrs['phone_number'])

        otp_row = PhoneOTP.objects.filter(
            phone_number=phone,
            is_used=False,
            expires_at__gt=timezone.now()
        ).order_by('-created_at').first()

        if otp_row is None or otp_row.attempts >= MAX_OTP_ATTEMPTS:
            raise serializers.ValidationError('Invalid or expired OTP.')

        if not check_password(attrs['otp'], otp_row.code_hash):
            otp_row.attempts += 1
            otp_row.save(update_fields=['attempts'])
            raise serializers.ValidationError('Invalid or expired OTP.')

        user = User.objects.filter(phone_number=phone, is_active=True).first()
        if user is None:
            raise serializers.ValidationError('Invalid or expired OTP.')

        otp_row.is_used = True
        otp_row.save(update_fields=['is_used'])

        attrs['user'] = user
        return attrs


class GoogleLoginSerializer(serializers.Serializer):
    id_token = serializers.CharField()

    def validate(self, attrs):
        client_id = os.getenv('GOOGLE_CLIENT_ID')
        if not client_id:
            raise serializers.ValidationError('Google login is not configured on the server.')

        try:
            info = google_id_token.verify_oauth2_token(
                attrs['id_token'],
                google_requests.Request(),
                client_id
            )
        except ValueError:
            raise serializers.ValidationError('Invalid Google token.')

        if not info.get('email') or not info.get('email_verified'):
            raise serializers.ValidationError('Google email is not verified.')

        attrs['email'] = info['email']
        attrs['first_name'] = info.get('given_name', '')
        attrs['last_name'] = info.get('family_name', '')
        return attrs