"""
Core models for MediaCloud
"""
from django.db import models
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.utils import timezone
from argon2 import PasswordHasher
from django.core.exceptions import ValidationError
import re


class UserManager(BaseUserManager):
    """Custom user manager for phone-based authentication"""
    
    def create_user(self, phone_number, password=None, **extra_fields):
        """Create and return a user with phone number"""
        if not phone_number:
            raise ValueError('Phone number is required')
        
        user = self.model(phone_number=phone_number, **extra_fields)
        if password:
            hasher = PasswordHasher()
            user.password_hash = hasher.hash(password)
            user.must_set_password = False
        user.save(using=self._db)
        return user
    
    def create_superuser(self, phone_number, password=None, **extra_fields):
        """Create and return a superuser"""
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_admin', True)
        extra_fields.setdefault('is_active', True)
        extra_fields.setdefault('must_set_password', False)
        
        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_admin') is not True:
            raise ValueError('Superuser must have is_admin=True.')
        
        return self.create_user(phone_number, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    """
    Custom user model with phone-based authentication
    Phone number = username (invite-only system)
    """
    phone_number = models.CharField(
        max_length=20,
        unique=True,
        db_index=True,
        help_text="Phone number used as username"
    )
    name = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        help_text="User's display name"
    )
    password_hash = models.CharField(
        max_length=255,
        null=True,
        blank=True,
        help_text="Argon2 hashed password"
    )
    must_set_password = models.BooleanField(
        default=True,
        help_text="User must set password on next login"
    )
    is_active = models.BooleanField(
        default=True,
        help_text="Designates whether this user can log in"
    )
    is_admin = models.BooleanField(
        default=False,
        help_text="Designates admin privileges"
    )
    is_staff = models.BooleanField(
        default=False,
        help_text="Designates staff privileges"
    )
    created_at = models.DateTimeField(default=timezone.now)
    last_login_at = models.DateTimeField(null=True, blank=True)
    
    objects = UserManager()
    
    USERNAME_FIELD = 'phone_number'
    REQUIRED_FIELDS = []
    
    class Meta:
        db_table = 'users'
        indexes = [
            models.Index(fields=['phone_number']),
            models.Index(fields=['is_active']),
        ]
    
    def __str__(self):
        return self.phone_number
    
    def clean(self):
        """Validate phone number format"""
        if self.phone_number:
            # Basic phone number validation (digits, +, -, spaces, parentheses)
            if not re.match(r'^[\d\+\-\(\)\s]+$', self.phone_number):
                raise ValidationError({'phone_number': 'Invalid phone number format'})
    
    def set_password(self, raw_password):
        """Set password using Argon2"""
        if not raw_password:
            raise ValueError('Password cannot be empty')
        if len(raw_password) < 8:
            raise ValueError('Password must be at least 8 characters')
        
        hasher = PasswordHasher()
        self.password_hash = hasher.hash(raw_password)
        self.must_set_password = False
        self.save(update_fields=['password_hash', 'must_set_password'])
    
    def check_password(self, raw_password):
        """Check password using Argon2"""
        if not self.password_hash:
            return False
        
        try:
            hasher = PasswordHasher()
            hasher.verify(self.password_hash, raw_password)
            return True
        except Exception:
            return False
    
    def has_perm(self, perm, obj=None):
        """Check if user has permission"""
        if self.is_admin:
            return True
        return super().has_perm(perm, obj)
    
    def has_module_perms(self, app_label):
        """Check if user has module permissions"""
        if self.is_admin:
            return True
        return super().has_module_perms(app_label)
    
    @property
    def is_superuser(self):
        return self.is_admin

