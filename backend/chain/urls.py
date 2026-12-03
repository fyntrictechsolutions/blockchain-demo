from django.urls import path
from .views import PassportView, TransactionStatusView

urlpatterns = [
    path(
        'passport/<str:batch_code>/',
        PassportView.as_view(),
        name='passport'
    ),
    # Path from the project plan PDF: GET /api/chain/tx/<hash>/
    path(
        'chain/tx/<str:tx_hash>/',
        TransactionStatusView.as_view(),
        name='transaction-status'
    ),
    # Old path, kept so nothing that already uses it breaks
    path(
        'tx/<str:tx_hash>/',
        TransactionStatusView.as_view(),
        name='transaction-status-short'
    ),
]