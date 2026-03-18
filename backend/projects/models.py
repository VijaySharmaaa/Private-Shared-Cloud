"""
Project models for MediaCloud
"""
from django.db import models
from django.conf import settings
from django.utils import timezone


class Project(models.Model):
    """
    Project model - only admins can create projects
    Users are assigned to projects with specific roles
    """
    name = models.CharField(max_length=255, db_index=True)
    description = models.TextField(blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name='created_projects'
    )
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)
    is_active = models.BooleanField(default=True)
    
    # Many-to-many relationship with users through UserProject
    users = models.ManyToManyField(
        settings.AUTH_USER_MODEL,
        through='UserProject',
        through_fields=('project', 'user'),
        related_name='projects'
    )
    
    class Meta:
        db_table = 'projects'
        indexes = [
            models.Index(fields=['name']),
            models.Index(fields=['is_active']),
        ]
        ordering = ['-created_at']
    
    def __str__(self):
        return self.name


class UserProject(models.Model):
    """
    Through model for User-Project relationship with RBAC roles
    """
    ROLE_ADMIN = 'admin'
    ROLE_EDITOR = 'editor'
    ROLE_VIEWER = 'viewer'
    
    ROLE_CHOICES = [
        (ROLE_ADMIN, 'Admin'),
        (ROLE_EDITOR, 'Editor'),
        (ROLE_VIEWER, 'Viewer'),
    ]
    
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='user_projects'
    )
    project = models.ForeignKey(
        Project,
        on_delete=models.CASCADE,
        related_name='user_projects'
    )
    role = models.CharField(
        max_length=20,
        choices=ROLE_CHOICES,
        default=ROLE_VIEWER
    )
    added_at = models.DateTimeField(default=timezone.now)
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name='assigned_user_projects'
    )
    
    class Meta:
        db_table = 'user_projects'
        unique_together = [['user', 'project']]
        indexes = [
            models.Index(fields=['user', 'project']),
            models.Index(fields=['role']),
        ]
    
    def __str__(self):
        return f"{self.user.phone_number} - {self.project.name} ({self.role})"
    
    def has_permission(self, permission):
        """
        Check if user has a specific permission based on role
        """
        if self.role == self.ROLE_ADMIN:
            return True
        elif self.role == self.ROLE_EDITOR:
            return permission in ['view', 'upload', 'edit', 'delete']
        elif self.role == self.ROLE_VIEWER:
            return permission == 'view'
        return False

