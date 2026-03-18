"""
Serializers for core app
"""
from rest_framework import serializers
from django.contrib.auth import get_user_model
from rest_framework_simplejwt.tokens import RefreshToken
from .models import User

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    """User serializer"""
    class Meta:
        model = User
        fields = ('id', 'phone_number', 'name', 'is_admin', 'is_staff', 'is_active', 'must_set_password', 'created_at', 'last_login_at')
        read_only_fields = ('id', 'created_at', 'last_login_at')


class LoginSerializer(serializers.Serializer):
    """Login serializer"""
    phone_number = serializers.CharField()
    password = serializers.CharField(write_only=True)
    
    def validate(self, attrs):
        phone_number = attrs.get('phone_number')
        password = attrs.get('password')
        
        try:
            user = User.objects.get(phone_number=phone_number)
        except User.DoesNotExist:
            raise serializers.ValidationError({
                'phone_number': 'Account not provisioned. Contact administrator.'
            })
        
        if not user.is_active:
            raise serializers.ValidationError({
                'phone_number': 'Account is inactive. Contact administrator.'
            })
        
        # Verify password first (needed to authenticate even if name is missing)
        if not user.check_password(password):
            raise serializers.ValidationError({
                'password': 'Invalid password.'
            })
        
        # Check if user needs to set name (first time login)
        if not user.name:
            attrs['user'] = user
            attrs['needs_name'] = True
            attrs['needs_password_setup'] = False
            return attrs
        
        # Check if password needs to be set (no password hash or must_set_password flag)
        if not user.password_hash or user.must_set_password:
            attrs['user'] = user
            attrs['needs_password_setup'] = True
            attrs['needs_name'] = False
            return attrs
        
        # Check if user is using default password "12345"
        if user.check_password('12345'):
            attrs['user'] = user
            attrs['needs_password_setup'] = True
            attrs['needs_name'] = False
            return attrs
        
        attrs['user'] = user
        attrs['needs_password_setup'] = False
        attrs['needs_name'] = False
        return attrs


class SetPasswordSerializer(serializers.Serializer):
    """Set password serializer"""
    password = serializers.CharField(write_only=True, min_length=8)
    confirm_password = serializers.CharField(write_only=True)
    
    def validate(self, attrs):
        password = attrs.get('password')
        confirm_password = attrs.get('confirm_password')
        
        if password != confirm_password:
            raise serializers.ValidationError({
                'confirm_password': 'Passwords do not match.'
            })
        
        return attrs


class TokenResponseSerializer(serializers.Serializer):
    """Token response serializer"""
    access = serializers.CharField()
    refresh = serializers.CharField()
    user = UserSerializer()

