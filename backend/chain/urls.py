from django.urls import path
from .views import PassportView, TransactionStatusView, ChainTransactionListView  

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

    path(
        'chain/transactions/',                           # NEW
        ChainTransactionListView.as_view(),              # NEW
        name='chain-transactions'                        # NEW
    ),
    # Old path, kept so nothing that already uses it breaks
    path(
        'tx/<str:tx_hash>/',
        TransactionStatusView.as_view(),
        name='transaction-status-short'
    ),
]