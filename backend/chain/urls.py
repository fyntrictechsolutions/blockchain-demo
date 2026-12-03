
from django.urls import path
from .views import PassportView, TransactionStatusView

urlpatterns = [
    path(
        'passport/<str:batch_code>/',
        PassportView.as_view(),
        name='passport'
    ),
    path(
        'tx/<str:tx_hash>/',
        TransactionStatusView.as_view(),
        name='transaction-status'
    ),
]
