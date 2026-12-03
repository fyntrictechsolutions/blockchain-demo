from django.urls import path
from .views import OrderListCreateView, OrderDeliverView,   OrderCancelView

urlpatterns = [
    path('orders/', OrderListCreateView.as_view(), name='order-list-create'),
    path('orders/<int:pk>/deliver/', OrderDeliverView.as_view(), name='order-deliver'),

    #POST /api/orders/1/cancel/
    path('orders/<int:pk>/cancel/', OrderCancelView.as_view(), name='order-cancel'),
]