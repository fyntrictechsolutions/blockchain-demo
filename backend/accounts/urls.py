from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from .views import (
    RegisterView,
    LoginView,
    MeView,
    UserDirectoryView,
    UserStatusUpdateView,
    ForgotPasswordView,
    ResetPasswordView,
    ChangePasswordView,
    LogoutView,
    SendOTPView,
    VerifyOTPView,
    GoogleLoginView,
)

urlpatterns = [
    path('register/', RegisterView.as_view(), name='register'),
    # POST http://127.0.0.1:8000/api/auth/token/   (username or email, plus password)
    path('token/', LoginView.as_view(), name='token_obtain_pair'),
    path('token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    # GET http://127.0.0.1:8000/api/auth/me/  (needs login token)
    path('me/', MeView.as_view(), name='me'),
    path('users/', UserDirectoryView.as_view(), name='user-directory'),
    path('users/<int:pk>/status/', UserStatusUpdateView.as_view(), name='user-status'),
    #  POST http://127.0.0.1:8000/api/auth/forgot-password/
    path('forgot-password/', ForgotPasswordView.as_view(), name='forgot_password'),
    # POST http://127.0.0.1:8000/api/auth/reset-password/
    path('reset-password/', ResetPasswordView.as_view(), name='reset_password'),
    # POST http://127.0.0.1:8000/api/auth/change-password/  (needs login token)
    path('change-password/', ChangePasswordView.as_view(), name='change_password'),
    # POST http://127.0.0.1:8000/api/auth/logout/  (needs login token)
    path('logout/', LogoutView.as_view(), name='logout'),
    # POST http://127.0.0.1:8000/api/auth/otp/send/
    path('otp/send/', SendOTPView.as_view(), name='otp_send'),
    # POST http://127.0.0.1:8000/api/auth/otp/verify/
    path('otp/verify/', VerifyOTPView.as_view(), name='otp_verify'),
    # POST http://127.0.0.1:8000/api/auth/google/
    path('google/', GoogleLoginView.as_view(), name='google_login'),
]