"""
URLs for core app
"""
from django.urls import path
from . import views

urlpatterns = [
    path('login/', views.login, name='login'),
    path('set-password/', views.set_password, name='set-password'),
    path('refresh/', views.refresh_token, name='refresh-token'),
    path('me/', views.me, name='me'),
    path('provision/', views.provision_users, name='provision-users'),
    path('users/', views.list_users, name='list-users'),
    path('users/<int:user_id>/reset-password/', views.reset_user_password, name='reset-user-password'),
    path('users/<int:user_id>/delete/', views.delete_user, name='delete-user'),
]

