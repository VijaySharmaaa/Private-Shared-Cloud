"""
Views for folders app
"""
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from django.db.models import Q
from media.models import MediaCollection, MediaFile
from media.serializers import MediaCollectionSerializer, MediaCollectionDetailSerializer, MediaFileSerializer
from media.utils import get_default_album_for_user, filter_duplicates_for_download, organize_files_by_duplicates
from projects.models import Project, UserProject


class MediaCollectionViewSet(viewsets.ModelViewSet):
    """
    ViewSet for media collections
    """
    queryset = MediaCollection.objects.all()
    serializer_class = MediaCollectionSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        """Get collections filtered by project access - only show collections with media from accessible projects"""
        user = self.request.user
        project_id = self.request.query_params.get('project_id')
        
        # Build media file filter based on project access
        if project_id:
            # Filter by specific project if user has access
            if user.is_admin or UserProject.objects.filter(user=user, project_id=project_id).exists():
                # Only show collections that contain media from this project
                return MediaCollection.objects.filter(
                    media_files__project_id=project_id
                ).prefetch_related('media_files', 'created_by').distinct().order_by('-created_at', '-id')
            else:
                # No access - return empty queryset
                return MediaCollection.objects.none()
        elif not user.is_admin:
            # Non-admins can ONLY see collections with media from projects they're assigned to
            user_projects = Project.objects.filter(
                user_projects__user=user,
                is_active=True
            ).values_list('id', flat=True)
            if user_projects:
                # User has projects - only show collections with media from their projects
                return MediaCollection.objects.filter(
                    media_files__project_id__in=list(user_projects)
                ).prefetch_related('media_files', 'created_by').distinct().order_by('-created_at', '-id')
            else:
                # User has no projects - show nothing
                return MediaCollection.objects.none()
        else:
            # Admin - all collections
            return MediaCollection.objects.all().prefetch_related('media_files', 'created_by').order_by('-created_at', '-id')
    
    def perform_create(self, serializer):
        """Create collection"""
        serializer.save(created_by=self.request.user)

    def retrieve(self, request, *args, **kwargs):
        """Use detail serializer to return full media list (filtered by project access)"""
        instance = self.get_object()
        user = request.user
        
        # Filter media files by project access
        media_files_queryset = instance.media_files.all()
        
        if not user.is_admin:
            user_projects = Project.objects.filter(
                user_projects__user=user,
                is_active=True
            ).values_list('id', flat=True)
            if user_projects:
                # Only include media files from user's projects
                media_files_queryset = media_files_queryset.filter(project_id__in=list(user_projects))
            else:
                # User has no projects - no media files
                media_files_queryset = media_files_queryset.none()
        
        # Create a custom serializer that uses the filtered queryset
        # We'll manually serialize the collection and replace media_files
        serializer = MediaCollectionDetailSerializer(instance, context={'request': request})
        data = serializer.data
        
        # Replace media_files with filtered version
        filtered_media_serializer = MediaFileSerializer(
            media_files_queryset.prefetch_related('duplicate_groups').order_by('-uploaded_at', '-id'),
            many=True,
            context={'request': request}
        )
        data['media_files'] = filtered_media_serializer.data
        data['media_count'] = media_files_queryset.count()
        
        return Response(data)
    
    @action(detail=True, methods=['post'])
    def add_media(self, request, pk=None):
        """Add media files to collection (only from accessible projects)"""
        collection = self.get_object()
        user = request.user
        media_ids = request.data.get('media_ids', [])
        
        media_files = MediaFile.objects.filter(id__in=media_ids)
        
        # Apply project filtering - only allow adding media from accessible projects
        if not user.is_admin:
            user_projects = Project.objects.filter(
                user_projects__user=user,
                is_active=True
            ).values_list('id', flat=True)
            if user_projects:
                # User has projects - only allow files from their projects
                media_files = media_files.filter(project_id__in=list(user_projects))
            else:
                # User has no projects - no access
                return Response(
                    {'error': 'No access to any projects'},
                    status=status.HTTP_403_FORBIDDEN
                )
        
        collection.media_files.add(*media_files)
        
        return Response(MediaCollectionSerializer(collection).data)
    
    @action(detail=True, methods=['post'])
    def remove_media(self, request, pk=None):
        """Remove media files from collection"""
        collection = self.get_object()
        media_ids = request.data.get('media_ids', [])
        
        media_files = MediaFile.objects.filter(id__in=media_ids)
        collection.media_files.remove(*media_files)
        
        return Response(MediaCollectionSerializer(collection).data)
    
    def destroy(self, request, *args, **kwargs):
        """Delete collection (only creator or superuser can delete)"""
        collection = self.get_object()
        
        # Allow deletion if user is the creator or a superuser
        if collection.created_by != request.user and not request.user.is_admin:
            return Response(
                {'error': 'Only collection creator or admin can delete'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        return super().destroy(request, *args, **kwargs)

    @action(detail=False, methods=['get'])
    def default(self, request):
        """Get or create the user's default album"""
        album = get_default_album_for_user(request.user)
        serializer = MediaCollectionSerializer(album, context={'request': request})
        return Response(serializer.data)
    
    @action(detail=True, methods=['get'])
    def download(self, request, pk=None):
        """
        Download all media files in collection as ZIP (ORIGINAL QUALITY, NO COMPRESSION)
        Organizes duplicates into separate folders (Photos/duplicate_group_1/, etc.)
        Only includes media files from accessible projects.
        """
        from io import BytesIO
        from django.http import StreamingHttpResponse
        import zipfile
        import os
        
        collection = self.get_object()
        user = request.user
        media_files = collection.media_files.all().prefetch_related('duplicate_groups')
        
        # Apply project filtering - only download media from accessible projects
        if not user.is_admin:
            user_projects = Project.objects.filter(
                user_projects__user=user,
                is_active=True
            ).values_list('id', flat=True)
            if user_projects:
                # User has projects - only include files from their projects
                media_files = media_files.filter(project_id__in=list(user_projects))
            else:
                # User has no projects - no access
                return Response(
                    {'error': 'No access to any projects'},
                    status=status.HTTP_403_FORBIDDEN
                )
        
        if not media_files.exists():
            return Response({'error': 'Collection is empty'}, status=status.HTTP_404_NOT_FOUND)
        
        # Organize files by duplicate groups (all files included, organized into folders)
        file_paths = organize_files_by_duplicates(media_files)
        
        # Track filenames per folder to handle collisions
        folder_filenames = {}  # folder_path -> set of used filenames
        
        # Create ZIP in memory - store original files (NO recompression of media)
        zip_buffer = BytesIO()
        
        with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zip_file:
            for media_file, (folder_path, filename) in file_paths.items():
                if not os.path.exists(media_file.file_path):
                    continue
                
                # Initialize folder tracking if needed
                if folder_path not in folder_filenames:
                    folder_filenames[folder_path] = set()
                
                # Handle filename collisions within the same folder
                base, ext = os.path.splitext(filename)
                candidate = filename
                counter = 1
                while candidate in folder_filenames[folder_path]:
                    candidate = f"{base}_{counter}{ext}"
                    counter += 1
                folder_filenames[folder_path].add(candidate)
                
                # Add original file to ZIP - no compression, original quality preserved
                arcname = os.path.join(folder_path, candidate)
                zip_file.write(media_file.file_path, arcname=arcname)
        
        zip_buffer.seek(0)
        
        # Stream response
        response = StreamingHttpResponse(zip_buffer, content_type='application/zip')
        safe_name = collection.name.replace(' ', '_').replace('/', '_')
        response['Content-Disposition'] = f'attachment; filename="{safe_name}.zip"'
        return response

