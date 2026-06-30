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
        """Get face crop thumbnail URL (server-side cropped, single face)"""
        best_face = self._get_best_face_cached(obj)
        if best_face and best_face.media_file and best_face.media_file.is_processed:
            return f"/api/people/{obj.id}/face_thumbnail/"
        return None

    def get_face_crop(self, obj):
        """Return face crop info for client-side face thumbnails."""
        best_face = self._get_best_face_cached(obj)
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

    def _get_best_face_cached(self, obj):
        """Cache best face per person to avoid duplicate computation."""
        cache = getattr(self, '_best_face_cache', None)
        if cache is None:
            self._best_face_cache = cache = {}
        if obj.id not in cache:
            cache[obj.id] = self._get_best_face(obj)
        return cache[obj.id]

    def _get_best_face(self, obj):
        """
        Return the best face for thumbnail display.
        Prefers: frontal full faces > frontal faces > largest high-confidence face.
        Always returns a face if any exist (no more returning None for non-frontal).
        """
        faces = self._get_prefetched_faces(obj)
        if faces is None:
            faces = list(obj.faces.select_related('media_file').all())

        # Filter to faces with processed media files that have dimensions
        valid_faces = [
            f for f in faces
            if f.media_file and f.media_file.is_processed and f.media_file.width and f.media_file.height
        ]

        if not valid_faces:
            return None

        def face_score(f):
            """Score a face: higher is better for thumbnails."""
            score = (f.confidence or 0.0) * 100
            # Bonus for larger faces (better quality embedding)
            score += min((f.width or 0) * (f.height or 0) / 10000, 50)
            # Big bonus for frontal faces
            if getattr(f, 'is_frontal', False):
                score += 200
            # Bonus for full faces (not clipped by edge)
            if self._is_full_face(f):
                score += 100
            return score

        return max(valid_faces, key=face_score)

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

