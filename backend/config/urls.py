from django.urls import path, include 
from django.conf import settings
from django.conf.urls.static import static
from .admin_site import manufacturer_admin_site

urlpatterns = [
    path('admin/', manufacturer_admin_site.urls),
    path('api/', include('catalog.urls')), 
    path('api/auth/',include('accounts.urls')), #registration request POST http://127.0.0.1:8000/api/auth/register/
    path('api/',include('orders.urls')),
    path('api/',include('chain.urls')),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)