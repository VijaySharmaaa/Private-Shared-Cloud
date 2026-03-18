"""
Serializers for people app
"""
from django.conf import settings
from rest_framework import serializers
from .models import Person, FaceDetection
from media.serializers import MediaFileSerializer


class FaceDetectionSerializer(serializers.ModelSerializer):
    """Face detection serializer"""
    media_file = MediaFileSerializer(read_only=True)
    
    class Meta:
        model = FaceDetection
        fields = (
            'id', 'media_file', 'person', 'x', 'y', 'width', 'height',
            'confidence', 'detected_at'
        )
        read_only_fields = ('id', 'detected_at')


class PersonSerializer(serializers.ModelSerializer):
    """Person serializer"""
    media_count = serializers.IntegerField(read_only=True)
    photo_count = serializers.IntegerField(read_only=True)
    video_count = serializers.IntegerField(read_only=True)
    face_image_url = serializers.SerializerMethodField()
    face_crop = serializers.SerializerMethodField()
    
    class Meta:
        model = Person
        fields = (
            'id', 'name', 'media_count', 'photo_count', 'video_count',
            'face_image_url', 'face_crop', 'created_at', 'updated_at'
        )
        read_only_fields = ('id', 'created_at', 'updated_at')
    
    def get_face_image_url(self, obj):
        """Get thumbnail URL of the first face detection's media file"""
        best_face = self._get_best_face(obj)
        if best_face and best_face.media_file and best_face.media_file.is_processed:
            # Return the thumbnail URL endpoint (correct path: /api/media/files/{id}/thumbnail/)
            return f"/api/media/files/{best_face.media_file.id}/thumbnail/"
        return None

    def get_face_crop(self, obj):
        """Return face crop info for client-side face thumbnails."""
        best_face = self._get_best_face(obj)
        if not best_face or not best_face.media_file or not best_face.media_file.is_processed:
            return None

        media_file = best_face.media_file
        if not media_file.width or not media_file.height:
            return None

        return {
            'x': best_face.x,
            'y': best_face.y,
            'width': best_face.width,
            'height': best_face.height,
            'image_width': media_file.width,
            'image_height': media_file.height
        }

    def _get_best_face(self, obj):
        """Only return full frontal faces for thumbnails - no fallback."""
        faces = self._get_prefetched_faces(obj)
        if faces is None:
            faces = list(obj.faces.select_related('media_file').all())

        # Filter to only full frontal faces with processed media files
        valid_faces = [
            f for f in faces 
            if f.media_file and f.media_file.is_processed and f.media_file.width and f.media_file.height
        ]
        
        # Debug: check why faces are being filtered out
        if valid_faces and not any(self._is_full_face(f) for f in valid_faces):
            # Log for debugging (can be removed later)
            import logging
            logger = logging.getLogger(__name__)
            for f in valid_faces[:3]:  # Check first 3 faces
                is_frontal = getattr(f, "is_frontal", False)
                logger.debug(
                    f"Person {obj.id} face {f.id}: is_frontal={is_frontal}, "
                    f"media_processed={f.media_file.is_processed}, "
                    f"media_size={f.media_file.width}x{f.media_file.height}, "
                    f"face_size={f.width}x{f.height}, face_pos=({f.x},{f.y})"
                )
        
        full_faces = [f for f in valid_faces if self._is_full_face(f)]
        
        if not full_faces:
            return None

        # Return the best full frontal face
        return max(
            full_faces,
            key=lambda f: (f.confidence or 0.0, (f.width or 0) * (f.height or 0))
        )

    def _get_prefetched_faces(self, obj):
        cache = getattr(obj, "_prefetched_objects_cache", {}) or {}
        if "faces" in cache:
            return cache.get("faces") or []
        return None

    def _is_full_face(self, face):
        media_file = getattr(face, "media_file", None)
        if not media_file or not media_file.width or not media_file.height:
            return False
        if getattr(face, "is_frontal", False) is False:
            return False

        width = face.width or 0
        height = face.height or 0
        if width <= 0 or height <= 0:
            return False

        margin_ratio = getattr(settings, "FACE_FULL_MARGIN_RATIO", 0.08)
        min_margin_px = getattr(settings, "FACE_FULL_MIN_MARGIN_PX", 4)
        pad = max(min_margin_px, int(min(width, height) * margin_ratio))

        return (
            face.x >= pad and face.y >= pad and
            (face.x + width) <= (media_file.width - pad) and
            (face.y + height) <= (media_file.height - pad)
        )

