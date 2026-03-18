"""
URLs for people app
"""
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views

router = DefaultRouter()
router.register(r'', views.PersonViewSet, basename='person')
router.register(r'faces', views.FaceDetectionViewSet, basename='facedetection')

urlpatterns = [
    path('', include(router.urls)),
]

