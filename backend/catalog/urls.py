from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import ProductViewSet, BatchViewSet, TamperCertificateView,AdminDashboardView

# 1. Create a router object
router = DefaultRouter()

# 2. Register our ViewSets with the router
""" Corresponds to 
GET /api/products/	
POST /api/products/	
GET /api/products/5/	
PUT /api/products/5/	
PATCH /api/products/5/	
DELETE /api/products/5/"""
router.register(r'products', ProductViewSet, basename='product')
router.register(r'batches', BatchViewSet, basename='batch')

# 3. The API URLs are determined automatically by the router
urlpatterns = [
    # Tamper simulation (admin, demo only): POST /api/admin/tamper/<batch_code>/
    path('admin/tamper/<str:batch_code>/', TamperCertificateView.as_view(), name='tamper-certificate'),
    # Same view under the path her frontend uses
    path('batches/<str:batch_code>/tamper-test-certificate/', TamperCertificateView.as_view(), name='tamper-certificate-frontend'),

    path('', include(router.urls)),
    path('manufacturer/dashboard/', AdminDashboardView.as_view(),name='admin-dashboard'),

]