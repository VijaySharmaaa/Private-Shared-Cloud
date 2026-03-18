"""
Admin configuration for core app
"""
from django.contrib import admin
from django.utils.html import format_html
from .models import User


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    """Admin interface for User model"""
    list_display = ('phone_number', 'is_active', 'is_admin', 'must_set_password', 'created_at', 'last_login_at')
    list_filter = ('is_active', 'is_admin', 'must_set_password', 'created_at')
    search_fields = ('phone_number',)
    readonly_fields = ('created_at', 'last_login_at', 'password_status')
    
    fieldsets = (
        ('Authentication', {
            'fields': ('phone_number', 'password_status', 'must_set_password')
        }),
        ('Permissions', {
            'fields': ('is_active', 'is_admin', 'is_staff')
        }),
        ('Timestamps', {
            'fields': ('created_at', 'last_login_at')
        }),
    )
    
    actions = ['reset_password', 'activate_users', 'deactivate_users']
    
    def password_status(self, obj):
        """Display password status"""
        if obj.password_hash:
            return format_html('<span style="color: green;">✓ Password Set</span>')
        else:
            return format_html('<span style="color: red;">✗ No Password</span>')
    password_status.short_description = 'Password Status'
    
    def reset_password(self, request, queryset):
        """Reset password for selected users"""
        count = 0
        for user in queryset:
            user.password_hash = None
            user.must_set_password = True
            user.save(update_fields=['password_hash', 'must_set_password'])
            count += 1
        self.message_user(request, f'Reset password for {count} user(s).')
    reset_password.short_description = 'Reset password (force new password on next login)'
    
    def activate_users(self, request, queryset):
        """Activate selected users"""
        count = queryset.update(is_active=True)
        self.message_user(request, f'Activated {count} user(s).')
    activate_users.short_description = 'Activate users'
    
    def deactivate_users(self, request, queryset):
        """Deactivate selected users"""
        count = queryset.update(is_active=False)
        self.message_user(request, f'Deactivated {count} user(s).')
    deactivate_users.short_description = 'Deactivate users'

