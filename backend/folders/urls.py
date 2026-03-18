"""
URLs for folders app
"""
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views

router = DefaultRouter()
router.register(r'', views.MediaCollectionViewSet, basename='collection')

urlpatterns = [
    path('', include(router.urls)),
]

