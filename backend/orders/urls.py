from django.urls import path
from .views import OrderListCreateView, OrderDeliverView

urlpatterns = [
    path('orders/', OrderListCreateView.as_view(), name='order-list-create'),
    path('orders/<int:pk>/deliver/', OrderDeliverView.as_view(), name='order-deliver'),
]