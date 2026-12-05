import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.utils import timezone
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework import generics
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView

from .models import User, PhoneOTP
from .permissions import IsManufacturerOwner
from .serializers import (
    RegisterSerializer,
    UserSerializer,
    UserDirectorySerializer,
    UserStatusSerializer,
    EmailOrUsernameTokenSerializer,
    ForgotPasswordSerializer,
    ResetPasswordSerializer,
    ChangePasswordSerializer,
    LogoutSerializer,
    SendOTPSerializer,
    VerifyOTPSerializer,
    GoogleLoginSerializer,
)


def tokens_for(user):
    refresh = RefreshToken.for_user(user)
    return {'refresh': str(refresh), 'access': str(refresh.access_token)}


def send_otp(phone_number, code):
    # Development only: print the code in the terminal.
    # Later, replace this line with a call to an SMS service.
    print(f'[DEV OTP] code for {phone_number}: {code}')


def make_username(email):
    base = email.split('@')[0][:140]
    username = base
    number = 1
    while User.objects.filter(username=username).exists():
        number += 1
        username = f'{base}{number}'
    return username


class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]


class LoginView(TokenObtainPairView):
    serializer_class = EmailOrUsernameTokenSerializer


class MeView(generics.RetrieveAPIView):
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        return self.request.user


class UserDirectoryView(generics.ListAPIView):
    serializer_class = UserDirectorySerializer
    permission_classes = [IsManufacturerOwner]
    queryset = User.objects.select_related('company').order_by('id')


class UserStatusUpdateView(generics.UpdateAPIView):
    serializer_class = UserStatusSerializer
    permission_classes = [IsManufacturerOwner]
    queryset = User.objects.filter(is_staff=False, is_superuser=False)
    http_method_names = ['patch', 'options', 'head']


class ForgotPasswordView(generics.GenericAPIView):
    serializer_class = ForgotPasswordSerializer
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data['email']

        user = User.objects.filter(email__iexact=email).first()
        if user:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            base_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000')
            link = f'{base_url}/reset-password/{uid}/{token}/'
            send_mail(
                subject='Reset your ProofMesh Mart password',
                message=f'Click this link to set a new password: {link}',
                from_email='no-reply@proofmesh.local',
                recipient_list=[user.email],
            )

        return Response(
            {'detail': 'If this email is registered, a reset link has been sent.'}
        )


class ResetPasswordView(generics.GenericAPIView):
    serializer_class = ResetPasswordSerializer
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({'detail': 'Password changed. You can log in now.'})


class ChangePasswordView(generics.GenericAPIView):
    serializer_class = ChangePasswordSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({'detail': 'Password changed.'})


class LogoutView(generics.GenericAPIView):
    serializer_class = LogoutSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({'detail': 'Logged out.'})


class SendOTPView(generics.GenericAPIView):
    serializer_class = SendOTPSerializer
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        phone = serializer.validated_data['phone_number']

        if User.objects.filter(phone_number=phone, is_active=True).exists():
            code = f'{secrets.randbelow(1_000_000):06d}'
            PhoneOTP.objects.filter(phone_number=phone, is_used=False).update(is_used=True)
            PhoneOTP.objects.create(
                phone_number=phone,
                code_hash=make_password(code),
                expires_at=timezone.now() + timedelta(minutes=5),
            )
            send_otp(phone, code)

        return Response(
            {'detail': 'If this phone number is registered, an OTP has been sent.'}
        )


class VerifyOTPView(generics.GenericAPIView):
    serializer_class = VerifyOTPSerializer
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data['user']
        return Response(tokens_for(user))


class GoogleLoginView(generics.GenericAPIView):
    serializer_class = GoogleLoginSerializer
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        user = User.objects.filter(email__iexact=data['email']).first()

        if user is None:
            user = User(
                username=make_username(data['email']),
                email=data['email'],
                first_name=data['first_name'],
                last_name=data['last_name'],
                role=User.Role.BUYER,
            )
            user.set_unusable_password()
            user.save()

        if not user.is_active:
            return Response(
                {'detail': 'This account is inactive.'},
                status=403
            )

        return Response({
            **tokens_for(user),
            "user": UserSerializer(user).data,
        })