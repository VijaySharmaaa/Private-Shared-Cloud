"""
Views for core app (authentication)
"""
from rest_framework import status, generics
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated, IsAdminUser
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken
from django.contrib.auth import get_user_model
from django.utils import timezone
from .serializers import (
    LoginSerializer,
    SetPasswordSerializer,
    TokenResponseSerializer,
    UserSerializer
)
import csv
import json
from io import StringIO

User = get_user_model()


@api_view(['POST'])
@permission_classes([AllowAny])
def login(request):
    """
    Login endpoint
    Returns JWT tokens or redirects to password setup
    """
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    
    user = serializer.validated_data['user']
    needs_password_setup = serializer.validated_data.get('needs_password_setup', False)
    needs_name = serializer.validated_data.get('needs_name', False)
    
    # Generate tokens (needed for both name setup and password setup)
    refresh = RefreshToken.for_user(user)
    
    if needs_name:
        return Response({
            'needs_name': True,
            'access': str(refresh.access_token),  # Provide token so user can set name
            'refresh': str(refresh),
            'user': UserSerializer(user).data,
            'message': 'Please provide your name'
        }, status=status.HTTP_200_OK)
    
    if needs_password_setup:
        return Response({
            'needs_password_setup': True,
            'access': str(refresh.access_token),  # Provide token so user can set password
            'refresh': str(refresh),
            'user': UserSerializer(user).data,
            'message': 'Password must be set before login'
        }, status=status.HTTP_200_OK)
    
    # Update last login
    user.last_login_at = timezone.now()
    user.save(update_fields=['last_login_at'])
    
    return Response({
        'access': str(refresh.access_token),
        'refresh': str(refresh),
        'user': UserSerializer(user).data
    }, status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def set_password(request):
    """
    Set password endpoint (for first-time setup or password reset)
    Also accepts name if user doesn't have one
    """
    user = request.user
    
    # Update name if provided and user doesn't have one
    name = request.data.get('name')
    name_updated = False
    if name and not user.name:
        user.name = name.strip()
        user.save(update_fields=['name'])
        name_updated = True
    
    # Check if user needs to set password
    # Allow if: must_set_password is True OR user is using default password "12345"
    is_using_default = user.password_hash and user.check_password('12345')
    if not user.must_set_password and not is_using_default:
        # If only name was updated, return success
        if name_updated:
            refresh = RefreshToken.for_user(user)
            return Response({
                'access': str(refresh.access_token),
                'refresh': str(refresh),
                'user': UserSerializer(user).data,
                'message': 'Name updated successfully. Please set a new password.'
            }, status=status.HTTP_200_OK)
        return Response({
            'error': 'Password already set. Use change password endpoint.'
        }, status=status.HTTP_400_BAD_REQUEST)
    
    serializer = SetPasswordSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    
    password = serializer.validated_data['password']
    
    # Don't allow setting password to default "12345"
    if password == '12345':
        # If only name was updated, return success but indicate password needs to be changed
        if name_updated:
            refresh = RefreshToken.for_user(user)
            return Response({
                'access': str(refresh.access_token),
                'refresh': str(refresh),
                'user': UserSerializer(user).data,
                'message': 'Name updated. Please set a new password (cannot use default password).'
            }, status=status.HTTP_200_OK)
        return Response({
            'error': 'Cannot use default password. Please choose a different password.'
        }, status=status.HTTP_400_BAD_REQUEST)
    
    user.set_password(password)
    user.must_set_password = False
    user.save(update_fields=['password_hash', 'must_set_password'])
    
    # Generate tokens after password is set
    refresh = RefreshToken.for_user(user)
    
    message = 'Password set successfully'
    if name_updated:
        message = 'Name and password set successfully'
    
    return Response({
        'access': str(refresh.access_token),
        'refresh': str(refresh),
        'user': UserSerializer(user).data,
        'message': message
    }, status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([AllowAny])  # Must be AllowAny since access token may be expired
def refresh_token(request):
    """
    Refresh JWT token
    Note: Must be AllowAny because access token may be expired when refresh is needed
    """
    refresh_token = request.data.get('refresh')
    
    if not refresh_token:
        return Response({
            'error': 'Refresh token required'
        }, status=status.HTTP_400_BAD_REQUEST)
    
    try:
        refresh = RefreshToken(refresh_token)
        access_token = refresh.access_token
        
        return Response({
            'access': str(access_token)
        }, status=status.HTTP_200_OK)
    except Exception as e:
        return Response({
            'error': 'Invalid refresh token'
        }, status=status.HTTP_401_UNAUTHORIZED)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def me(request):
    """
    Get current user info
    """
    return Response(UserSerializer(request.user).data)


@api_view(['POST'])
@permission_classes([IsAdminUser])
def provision_users(request):
    """
    Provision users from CSV or phone numbers list
    Admin only
    """
    import json
    
    phone_numbers = request.data.get('phone_numbers', [])
    csv_file = request.FILES.get('csv_file')
    
    if csv_file:
        # Parse CSV file
        decoded_file = csv_file.read().decode('utf-8')
        csv_reader = csv.reader(StringIO(decoded_file))
        phone_numbers = [row[0].strip() for row in csv_reader if row]
    elif phone_numbers:
        # Handle phone_numbers - could be a string (JSON) or a list
        if isinstance(phone_numbers, str):
            try:
                # Try to parse as JSON string
                phone_numbers = json.loads(phone_numbers)
            except (json.JSONDecodeError, TypeError):
                # If not JSON, treat as single phone number or newline-separated string
                phone_numbers = [p.strip() for p in phone_numbers.split('\n') if p.strip()]
        # Ensure it's a list
        if not isinstance(phone_numbers, list):
            phone_numbers = [phone_numbers] if phone_numbers else []
    
    if not phone_numbers:
        return Response({
            'error': 'No phone numbers provided'
        }, status=status.HTTP_400_BAD_REQUEST)
    
    created = []
    skipped = []
    
    for phone_number in phone_numbers:
        phone_number = phone_number.strip()
        if not phone_number:
            continue
        
        from argon2 import PasswordHasher
        hasher = PasswordHasher()
        default_password_hash = hasher.hash('12345')
        
        user, created_flag = User.objects.get_or_create(
            phone_number=phone_number,
            defaults={
                'password_hash': default_password_hash,
                'must_set_password': True,
                'is_active': True,
                'name': None  # Ensure name is not set for new users
            }
        )
        
        if created_flag:
            created.append(phone_number)
        else:
            # User already exists - reset to initial state for re-provisioning
            user.password_hash = default_password_hash
            user.must_set_password = True
            user.name = None  # Clear name so user can set it again
            user.is_active = True
            user.save(update_fields=['password_hash', 'must_set_password', 'name', 'is_active'])
            created.append(phone_number)  # Treat as created since we reset their state
    
    return Response({
        'created': created,
        'skipped': skipped,
        'total_created': len(created),
        'total_skipped': len(skipped),
        'message': f'Provisioned {len(created)} user(s). {len(skipped)} user(s) were skipped (already exist).'
    }, status=status.HTTP_201_CREATED)


@api_view(['GET'])
@permission_classes([IsAdminUser])
def list_users(request):
    """
    List all users with pagination and search (admin only)
    Supports search by phone_number and name
    """
    from django.core.paginator import Paginator
    from django.db.models import Q
    
    # Get search query
    search = request.query_params.get('search', '').strip()
    
    # Build queryset
    queryset = User.objects.all()
    
    # Apply search filter
    if search:
        queryset = queryset.filter(
            Q(phone_number__icontains=search) | Q(name__icontains=search)
        )
    
    # Order by created_at (newest first)
    queryset = queryset.order_by('-created_at')
    
    # Pagination
    page_size = int(request.query_params.get('page_size', 20))
    page_number = int(request.query_params.get('page', 1))
    
    paginator = Paginator(queryset, page_size)
    page_obj = paginator.get_page(page_number)
    
    serializer = UserSerializer(page_obj, many=True)
    
    return Response({
        'count': paginator.count,
        'next': page_obj.next_page_number() if page_obj.has_next() else None,
        'previous': page_obj.previous_page_number() if page_obj.has_previous() else None,
        'results': serializer.data,
        'page': page_number,
        'page_size': page_size,
        'total_pages': paginator.num_pages
    })


@api_view(['POST'])
@permission_classes([IsAdminUser])
def reset_user_password(request, user_id):
    """
    Reset a user's password to default "12345" (admin only)
    """
    try:
        user = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return Response({
            'error': 'User not found'
        }, status=status.HTTP_404_NOT_FOUND)
    
    # Prevent admin from resetting their own password (security measure)
    if user.id == request.user.id:
        return Response({
            'error': 'Cannot reset your own password. Use the change password feature instead.'
        }, status=status.HTTP_400_BAD_REQUEST)
    
    # Reset to default password "12345"
    from argon2 import PasswordHasher
    hasher = PasswordHasher()
    user.password_hash = hasher.hash('12345')
    user.must_set_password = True
    user.save(update_fields=['password_hash', 'must_set_password'])
    
    return Response({
        'message': f'Password reset for {user.phone_number}. User must set a new password on next login.',
        'user': UserSerializer(user).data
    }, status=status.HTTP_200_OK)


@api_view(['DELETE'])
@permission_classes([IsAdminUser])
def delete_user(request, user_id):
    """
    Delete a user (admin only)
    """
    try:
        user = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return Response({
            'error': 'User not found'
        }, status=status.HTTP_404_NOT_FOUND)
    
    # Prevent admin from deleting themselves
    if user.id == request.user.id:
        return Response({
            'error': 'Cannot delete your own account'
        }, status=status.HTTP_400_BAD_REQUEST)
    
    # Prevent deleting superusers
    if user.is_admin and user.is_staff:
        return Response({
            'error': 'Cannot delete superuser accounts'
        }, status=status.HTTP_400_BAD_REQUEST)
    
    phone_number = user.phone_number
    user.delete()
    
    return Response({
        'message': f'User {phone_number} deleted successfully'
    }, status=status.HTTP_200_OK)

