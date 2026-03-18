from django.contrib import admin
from .models import Project, UserProject


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = ['name', 'created_by', 'created_at', 'is_active']
    list_filter = ['is_active', 'created_at']
    search_fields = ['name', 'description']


@admin.register(UserProject)
class UserProjectAdmin(admin.ModelAdmin):
    list_display = ['user', 'project', 'role', 'added_at', 'added_by']
    list_filter = ['role', 'added_at']
    search_fields = ['user__phone_number', 'project__name']

