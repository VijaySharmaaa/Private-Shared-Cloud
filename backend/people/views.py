"""
Views for people app
"""
import os
import logging
from io import BytesIO
from django.db.models import Prefetch, Q
from django.http import FileResponse
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated, IsAdminUser
from rest_framework.response import Response
from PIL import Image
from .models import Person, FaceDetection
from .serializers import PersonSerializer, FaceDetectionSerializer
from media.models import MediaFile
from projects.models import Project, UserProject

logger = logging.getLogger(__name__)


class PersonViewSet(viewsets.ModelViewSet):
    """
    ViewSet for people
    """
    queryset = Person.objects.all()
    serializer_class = PersonSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        """Get all people with optimized queries - only return people with at least one media file from accessible projects"""
        from django.db.models import Count, Q, Case, When, IntegerField
        
        user = self.request.user
        project_id = self.request.query_params.get('project_id')
        
        # Build media file filter for Person queries (uses faces__media_file__project_id)
        person_media_filter = Q()
        # Build media file filter for FaceDetection queries (uses media_file__project_id)
        face_media_filter = Q()
        
        if project_id:
            # Filter by specific project if user has access
            if user.is_admin or UserProject.objects.filter(user=user, project_id=project_id).exists():
                person_media_filter = Q(faces__media_file__project_id=project_id)
                face_media_filter = Q(media_file__project_id=project_id)
            else:
                # No access - return empty queryset
                return Person.objects.none()
        elif not user.is_admin:
            # Non-admins can ONLY see people from projects they're assigned to
            user_project_ids = list(Project.objects.filter(
                user_projects__user=user,
                is_active=True
            ).values_list('id', flat=True))
            if user_project_ids:
                # User has projects - filter by their projects
                person_media_filter = Q(faces__media_file__project_id__in=user_project_ids)
                face_media_filter = Q(media_file__project_id__in=user_project_ids)
            else:
                # User has no projects - show nothing
                return Person.objects.none()
        
        return Person.objects.annotate(
            # Count distinct media files (photos/videos) this person appears in (from accessible projects)
            media_count=Count('faces__media_file_id', distinct=True, filter=person_media_filter),
            # Count distinct photos
            photo_count=Count(
                Case(
                    When(faces__media_file__media_type='image', then='faces__media_file_id'),
                    output_field=IntegerField()
                ),
                distinct=True,
                filter=person_media_filter
            ),
            # Count distinct videos
            video_count=Count(
                Case(
                    When(faces__media_file__media_type='video', then='faces__media_file_id'),
                    output_field=IntegerField()
                ),
                distinct=True,
                filter=person_media_filter
            )
        ).prefetch_related(
            Prefetch(
                'faces',
                queryset=FaceDetection.objects.select_related('media_file').filter(face_media_filter)
            )
        ).distinct().filter(
            # Only return people with at least one photo (video-only persons are excluded)
            photo_count__gt=0
        ).order_by('-media_count', '-created_at')
    
    @action(detail=True, methods=['get'])
    def media(self, request, pk=None):
        """Get all media files for a person (filtered by project access)"""
        person = self.get_object()
        user = request.user
        project_id = request.query_params.get('project_id')
        
        media_files = MediaFile.objects.filter(
            face_detections__person=person
        ).distinct().select_related('uploaded_by').prefetch_related('duplicate_groups')
        
        # Apply project filtering
        if project_id:
            # Check if user has access to this project
            if user.is_admin or UserProject.objects.filter(user=user, project_id=project_id).exists():
                media_files = media_files.filter(project_id=project_id)
            else:
                media_files = media_files.none()
        elif not user.is_admin:
            # Non-admins can ONLY see files from projects they're assigned to
            user_project_ids = list(Project.objects.filter(
                user_projects__user=user,
                is_active=True
            ).values_list('id', flat=True))
            if user_project_ids:
                # User has projects - show files from their projects only
                media_files = media_files.filter(project_id__in=user_project_ids)
            else:
                # User has no projects - show nothing
                media_files = media_files.none()
        
        media_files = media_files.order_by('-uploaded_at', '-id')
        
        from media.serializers import MediaFileSerializer
        return Response(MediaFileSerializer(media_files, many=True, context={'request': request}).data)
    
    @action(detail=True, methods=['get'])
    def face_thumbnail(self, request, pk=None):
        """
        Serve a server-side cropped face thumbnail for a person.
        Crops the best face from the original image, adds padding,
        and returns a square JPEG — clean single-face result like Google Photos.
        """
        person = self.get_object()

        # Find the best face for this person (prefer frontal, largest, highest confidence)
        faces = (
            FaceDetection.objects.filter(person=person)
            .select_related('media_file')
            .order_by('-confidence')
        )

        best_face = None
        best_score = -1
        for f in faces:
            if not f.media_file or not f.media_file.is_processed:
                continue
            if not f.media_file.width or not f.media_file.height:
                continue
            # Only use image files (PIL can't open videos)
            if f.media_file.media_type != 'image':
                continue
            if not os.path.exists(f.media_file.file_path):
                continue
            score = (f.confidence or 0) * 100
            score += min((f.width or 0) * (f.height or 0) / 10000, 50)
            if getattr(f, 'is_frontal', False):
                score += 200
            # Bonus for larger faces (better crop quality)
            score += min((f.width or 0), 500) / 10
            if score > best_score:
                best_score = score
                best_face = f

        if not best_face:
            return Response({'error': 'No face found'}, status=status.HTTP_404_NOT_FOUND)

        file_path = best_face.media_file.file_path
        if not os.path.exists(file_path):
            return Response({'error': 'Source file not found'}, status=status.HTTP_404_NOT_FOUND)

        try:
            with Image.open(file_path) as img:
                # Apply EXIF rotation FIRST — face coords from InsightFace/OpenCV
                # match the decoded (rotated) pixel layout
                from PIL import ImageOps
                img = ImageOps.exif_transpose(img)
                img_w, img_h = img.size

                # Face bbox with padding for natural framing
                fx, fy, fw, fh = best_face.x, best_face.y, best_face.width, best_face.height
                pad = int(max(fw, fh) * 0.45)

                # Make it square (centered on face)
                size = max(fw, fh) + pad * 2
                cx = fx + fw // 2
                cy = fy + fh // 2

                x1 = max(0, cx - size // 2)
                y1 = max(0, cy - size // 2)
                x2 = min(img_w, x1 + size)
                y2 = min(img_h, y1 + size)

                # Adjust if we hit image boundaries
                if x2 - x1 < size and x1 > 0:
                    x1 = max(0, x2 - size)
                if y2 - y1 < size and y1 > 0:
                    y1 = max(0, y2 - size)

                cropped = img.crop((x1, y1, x2, y2))

                # Resize to 256x256 for consistent thumbnails
                cropped = cropped.resize((256, 256), Image.Resampling.LANCZOS)

                # Convert to RGB if needed
                if cropped.mode in ('RGBA', 'LA', 'P'):
                    bg = Image.new('RGB', cropped.size, (255, 255, 255))
                    if cropped.mode == 'P':
                        cropped = cropped.convert('RGBA')
                    bg.paste(cropped, mask=cropped.split()[-1] if cropped.mode in ('RGBA', 'LA') else None)
                    cropped = bg

                buf = BytesIO()
                cropped.save(buf, 'JPEG', quality=90)
                buf.seek(0)

                return FileResponse(buf, content_type='image/jpeg')

        except Exception as e:
            logger.error(f'Error generating face thumbnail for person {pk}: {e}')
            return Response({'error': 'Failed to generate face thumbnail'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def update(self, request, *args, **kwargs):
        """Update person (admin can rename)"""
        person = self.get_object()

        # Only allow name updates
        if 'name' in request.data:
            person.name = request.data['name']
            person.save()
            # Sync album name
            from people.tasks import sync_person_album
            sync_person_album(person)

        return Response(PersonSerializer(person).data)
    
    @action(detail=True, methods=['post'])
    def merge(self, request, pk=None):
        """
        Merge another person into this person (Google Photos-like)
        POST /people/{id}/merge/ with {"source_person_id": <id>}
        """
        target_person = self.get_object()
        source_person_id = request.data.get('source_person_id')
        
        if not source_person_id:
            return Response(
                {'error': 'source_person_id is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            source_person = Person.objects.get(id=source_person_id)
        except Person.DoesNotExist:
            return Response(
                {'error': f'Person {source_person_id} not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        if source_person.id == target_person.id:
            return Response(
                {'error': 'Cannot merge a person with itself'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Move all faces from source to target
        face_count = source_person.faces.count()
        source_person.faces.update(person=target_person)
        
        # If target has no name but source does, use source's name
        if not target_person.name and source_person.name:
            target_person.name = source_person.name
            target_person.save()
        
        # Update target's embedding
        target_person.update_embedding()

        # Delete source person's album and sync target's album
        from people.tasks import sync_person_album
        from media.models import MediaCollection
        source_token = f"person_album:{source_person.id}"
        MediaCollection.objects.filter(description__icontains=source_token).delete()

        # Delete source person
        source_person.delete()

        # Sync target person's album with merged media
        sync_person_album(target_person)
        
        return Response({
            'message': f'Merged Person {source_person_id} into Person {target_person.id}',
            'faces_moved': face_count
        })


class FaceDetectionViewSet(viewsets.ReadOnlyModelViewSet):
    """
    ViewSet for face detections (read-only, with unassign action)
    """
    queryset = FaceDetection.objects.all()
    serializer_class = FaceDetectionSerializer
    permission_classes = [IsAuthenticated]
    
    @action(detail=True, methods=['post'])
    def unassign(self, request, pk=None):
        """
        Unassign a face from its person (Google Photos-like "Not this person")
        POST /people/faces/{id}/unassign/
        Optionally creates a new Person for this face
        """
        face = self.get_object()
        create_new_person = request.data.get('create_new_person', True)
        
        old_person_id = face.person.id if face.person else None
        face.person = None
        face.save()
        
        # Update old person's embedding if it exists
        if old_person_id:
            try:
                old_person = Person.objects.get(id=old_person_id)
                old_person.update_embedding()
            except Person.DoesNotExist:
                pass
        
        # Optionally create a new person for this face
        new_person = None
        if create_new_person:
            import numpy as np
            embedding = np.array(face.embedding)
            new_person = Person.objects.create(name="", embedding=embedding.tolist())
            face.person = new_person
            face.save()
        
        return Response({
            'message': f'Face unassigned from Person {old_person_id}',
            'new_person_id': new_person.id if new_person else None
        })

