from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import ProductViewSet, BatchViewSet, PublicPassportView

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
    path('passport/<str:batch_code>/', PublicPassportView.as_view(), name='public-passport'),
    path('', include(router.urls)),
]