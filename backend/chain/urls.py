from django.urls import path
from .views import PassportView

urlpatterns=[
    path('passport/<str:batch_code>/',PassportView.as_view(),name='passport')
]