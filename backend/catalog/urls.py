from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    BatchViewSet,
    ManufacturerDashboardView,
    ProductViewSet,
    PublicPassportView,
    TamperTestCertificateView,
)

# 1. Create a router object
router = DefaultRouter()

# 2. Register our ViewSets with the router
router.register(r'products', ProductViewSet, basename='product')
router.register(r'batches', BatchViewSet, basename='batch')

# 3. The API URLs are determined automatically by the router
urlpatterns = [
    path('admin/dashboard/', ManufacturerDashboardView.as_view(), name='admin-dashboard'),
    path('manufacturer/dashboard/', ManufacturerDashboardView.as_view(), name='manufacturer-dashboard'),
    path('passport/<str:batch_code>/', PublicPassportView.as_view(), name='public-passport'),
    path('batches/<str:batch_code>/tamper-test-certificate/', TamperTestCertificateView.as_view(), name='tamper-test-certificate'),
    path('', include(router.urls)),
]