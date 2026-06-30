"""
Views for projects app
"""
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated, IsAdminUser
from rest_framework.response import Response
from django.contrib.auth import get_user_model
from .models import Project, UserProject
from .serializers import ProjectSerializer, ProjectListSerializer, UserProjectSerializer

User = get_user_model()


class ProjectViewSet(viewsets.ModelViewSet):
    """
    ViewSet for Project model
    - Only admins can create/update/delete projects
    - Users can list projects they have access to
    """
    permission_classes = [IsAuthenticated]
    queryset = Project.objects.filter(is_active=True)
    
    def get_serializer_class(self):
        if self.action == 'list':
            return ProjectListSerializer
        return ProjectSerializer
    
    def get_queryset(self):
        """Filter projects based on user access - only admins can see projects"""
        user = self.request.user
        
        # Only admins can see projects
        if user.is_admin:
            return Project.objects.filter(is_active=True).select_related(
                'created_by'
            ).prefetch_related(
                'user_projects__user', 'user_projects__added_by'
            )

        # Regular users cannot see projects at all
        return Project.objects.none()
    
    def create(self, request, *args, **kwargs):
        """Only admins can create projects"""
        if not request.user.is_admin:
            return Response(
                {'error': 'Only admins can create projects'},
                status=status.HTTP_403_FORBIDDEN
            )
        return super().create(request, *args, **kwargs)
    
    def perform_create(self, serializer):
        """Set created_by and auto-add creator to the project"""
        project = serializer.save(created_by=self.request.user)
        UserProject.objects.get_or_create(
            user=self.request.user,
            project=project,
            defaults={'role': UserProject.ROLE_ADMIN, 'added_by': self.request.user},
        )
    
    def update(self, request, *args, **kwargs):
        """Only admins can update projects"""
        if not request.user.is_admin:
            return Response(
                {'error': 'Only admins can update projects'},
                status=status.HTTP_403_FORBIDDEN
            )
        return super().update(request, *args, **kwargs)
    
    def destroy(self, request, *args, **kwargs):
        """Only admins can delete projects (soft delete)"""
        if not request.user.is_admin:
            return Response(
                {'error': 'Only admins can delete projects'},
                status=status.HTTP_403_FORBIDDEN
            )
        instance = self.get_object()
        instance.is_active = False
        instance.save()
        return Response(status=status.HTTP_204_NO_CONTENT)
    
    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser])
    def add_user(self, request, pk=None):
        """Add a user to a project (admin only)"""
        project = self.get_object()
        user_id = request.data.get('user_id')
        # Role is no longer used, but kept for database compatibility (defaults to viewer)
        role = request.data.get('role', UserProject.ROLE_VIEWER)
        
        if not user_id:
            return Response(
                {'error': 'user_id is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            user = User.objects.get(id=user_id)
        except User.DoesNotExist:
            return Response(
                {'error': 'User not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        user_project, created = UserProject.objects.get_or_create(
            user=user,
            project=project,
            defaults={
                'role': role,  # Default to viewer for database compatibility
                'added_by': request.user
            }
        )
        
        if not created:
            # Update added_by if user already exists in project
            user_project.added_by = request.user
            user_project.save()
        
        # Refresh project instance to ensure accurate user count
        project.refresh_from_db()
        
        serializer = UserProjectSerializer(user_project)
        return Response(serializer.data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
    
    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser])
    def remove_user(self, request, pk=None):
        """Remove a user from a project (admin only)"""
        project = self.get_object()
        user_id = request.data.get('user_id')
        
        if not user_id:
            return Response(
                {'error': 'user_id is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            user_project = UserProject.objects.get(user_id=user_id, project=project)
            user_project.delete()
            return Response({'message': 'User removed from project'}, status=status.HTTP_200_OK)
        except UserProject.DoesNotExist:
            return Response(
                {'error': 'User is not in this project'},
                status=status.HTTP_404_NOT_FOUND
            )
    
    @action(detail=False, methods=['get'])
    def my_projects(self, request):
        """Get projects the current user has access to"""
        user = request.user

        if user.is_admin:
            # Admins see all active projects
            projects = Project.objects.filter(is_active=True).prefetch_related('user_projects')
        else:
            # Regular users see only projects they're assigned to
            projects = Project.objects.filter(
                is_active=True,
                user_projects__user=user,
            ).prefetch_related('user_projects')

        serializer = ProjectListSerializer(projects, many=True, context={'request': request})
        return Response(serializer.data)

