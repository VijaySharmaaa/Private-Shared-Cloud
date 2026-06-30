"""
Serializers for projects app
"""
from rest_framework import serializers
from .models import Project, UserProject
from django.contrib.auth import get_user_model

User = get_user_model()


class UserProjectSerializer(serializers.ModelSerializer):
    """Serializer for UserProject relationship"""
    user_id = serializers.IntegerField(source='user.id', read_only=True)
    user_phone = serializers.CharField(source='user.phone_number', read_only=True)
    user_name = serializers.CharField(source='user.name', read_only=True)
    added_by_phone = serializers.CharField(source='added_by.phone_number', read_only=True, allow_null=True)
    
    class Meta:
        model = UserProject
        fields = ['id', 'user_id', 'user_phone', 'user_name', 'role', 'added_at', 'added_by_phone']
        read_only_fields = ['id', 'added_at']


class ProjectSerializer(serializers.ModelSerializer):
    """Serializer for Project model"""
    created_by_name = serializers.CharField(source='created_by.name', read_only=True, allow_null=True)
    created_by_phone = serializers.CharField(source='created_by.phone_number', read_only=True, allow_null=True)
    user_count = serializers.SerializerMethodField()
    user_projects = UserProjectSerializer(many=True, read_only=True, source='user_projects.all')

    class Meta:
        model = Project
        fields = [
            'id', 'name', 'description', 'created_by', 'created_by_name', 'created_by_phone',
            'created_at', 'updated_at', 'is_active', 'user_count', 'user_projects'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at', 'created_by']

    def get_user_count(self, obj):
        """Use prefetched cache if available to avoid extra query"""
        cache = getattr(obj, '_prefetched_objects_cache', None)
        if cache and 'user_projects' in cache:
            return len(cache['user_projects'])
        return obj.user_projects.count()


class ProjectListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for project lists"""
    user_count = serializers.SerializerMethodField()

    class Meta:
        model = Project
        fields = ['id', 'name', 'description', 'created_at', 'is_active', 'user_count']
        read_only_fields = ['id', 'created_at']

    def get_user_count(self, obj):
        """Use prefetched cache if available to avoid extra query"""
        cache = getattr(obj, '_prefetched_objects_cache', None)
        if cache and 'user_projects' in cache:
            return len(cache['user_projects'])
        return obj.user_projects.count()

