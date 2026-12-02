import os
import re

from django.contrib.auth.hashers import check_password
from django.contrib.auth.tokens import default_token_generator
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
from .permissions import is_manufacturer_owner

MAX_OTP_ATTEMPTS = 5


def clean_phone(value):
    return ''.join(value.split())


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)
    company_name = serializers.CharField(required=False, allow_blank=True)
    phone_number = serializers.CharField(
        max_length=20,
        required=True,
        allow_null=False,
        allow_blank=False
    )
    class Meta:
        model = User
        fields = ['username', 'password', 'email', 'phone_number', 'role', 'company_name']

    def validate_phone_number(self, value):
        value = clean_phone(value)
        if not value:
            raise serializers.ValidationError('Phone number is required')
        if not re.fullmatch(r'\+?[0-9().-]+', value):
            raise serializers.ValidationError(
                'Enter a valid phone number using digits and standard phone punctuation.'
            )
        digits = re.sub(r'\D', '', value)
        if not 7 <= len(digits) <= 15:
            raise serializers.ValidationError(
                'Phone number must contain between 7 and 15 digits.'
            )
        if User.objects.filter(phone_number=value).exists():
            raise serializers.ValidationError('This phone number is already registered.')
        return value

    def validate_role(self, value):
        if value not in (User.Role.BUYER, User.Role.MANUFACTURER):
            raise serializers.ValidationError(
                'Only buyer or manufacturer accounts can be created through public registration. '
                'Manufacturer owner accounts must be provisioned securely.'
            )
        return value

    def validate(self, attrs):
        role = attrs.get('role')
        company_name = attrs.get('company_name', '').strip()
        if not company_name:
            raise serializers.ValidationError({'company_name': 'Company name is required.'})
        return attrs

    def create(self, validated_data):
        company_name = validated_data.pop('company_name', '').strip()
        role = validated_data['role']
        company_type = (
            Company.CompanyType.MANUFACTURER
            if role == User.Role.MANUFACTURER
            else Company.CompanyType.BUYER
        )
        company = Company.objects.create(
            company_name=company_name,
            company_type=company_type,
        )
        validated_data['company'] = company
        return User.objects.create_user(**validated_data)


class UserSerializer(serializers.ModelSerializer):
    is_owner = serializers.SerializerMethodField()
    company_name = serializers.CharField(
        source='company.company_name',
        read_only=True,
        default='',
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
            'is_owner',
        ]
        read_only_fields = fields

    def get_is_owner(self, user):
        return is_manufacturer_owner(user)


class UserDirectorySerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source='company.company_name', read_only=True, default='')
    can_manage = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'email',
            'role',
            'company_name',
            'is_active',
            'can_manage',
        ]
        read_only_fields = fields

    def get_can_manage(self, user):
        return not user.is_staff and not user.is_superuser


class UserStatusSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['is_active']


class EmailOrUsernameTokenSerializer(TokenObtainPairSerializer):
    def validate(self, attrs):
        identifier = attrs.get(self.username_field)
        if identifier and '@' in identifier:
            user = User.objects.filter(email__iexact=identifier).first()
            if user:
                attrs[self.username_field] = user.get_username()
        data = super().validate(attrs)
        data['user'] = UserSerializer(self.user).data
        data['access'] = data['access']
        data['refresh'] = data['refresh']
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
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_old_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError('Old password is wrong.')
        return value

    def save(self, **kwargs):
        user = self.context['request'].user
        user.set_password(self.validated_data['new_password'])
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