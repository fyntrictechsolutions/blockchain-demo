from django.urls import path
from .views import ChainTransactionListView, ChainTransactionStatusView

urlpatterns = [
    path('chain/transactions/', ChainTransactionListView.as_view(), name='chain-transaction-list'),
    path('chain/transactions/<str:tx_hash>/', ChainTransactionStatusView.as_view()),
]
