"""
People models for face recognition
"""
from django.db import models
from django.utils import timezone
import numpy as np


class Person(models.Model):
    """
    Person entity (clustered from face recognition)
    """
    name = models.CharField(max_length=255, blank=True, help_text="User-assigned name")

    # Representative embedding (centroid/prototype) for fast matching
    # Use [] (not None) for consistency and cleaner filtering.
    embedding = models.JSONField(
        default=list,
        blank=True,
        help_text="Representative face embedding vector (centroid)"
    )

    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "people"
        ordering = ["name", "-created_at"]

    def __str__(self):
        return self.name or f"Person {self.id}"

    def update_embedding(self, save=True):
        """
        Update the person's representative embedding as the centroid of all their faces.
        Stores [] when no valid embeddings exist.
        """
        qs = self.faces.all().only("embedding")
        if not qs.exists():
            self.embedding = []
            if save:
                self.save(update_fields=["embedding", "updated_at"])
            return

        vectors = []
        for face in qs:
            if face.embedding:
                vectors.append(np.asarray(face.embedding, dtype=np.float32))

        if not vectors:
            self.embedding = []
            if save:
                self.save(update_fields=["embedding", "updated_at"])
            return

        centroid = np.mean(np.stack(vectors, axis=0), axis=0)
        self.embedding = centroid.astype(float).tolist()

        if save:
            self.save(update_fields=["embedding", "updated_at"])


class FaceDetection(models.Model):
    """
    Detected face in a media file
    """
    media_file = models.ForeignKey(
        "media.MediaFile",
        on_delete=models.CASCADE,
        related_name="face_detections"
    )
    person = models.ForeignKey(
        Person,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="faces"
    )

    # Face location in image
    x = models.IntegerField()
    y = models.IntegerField()
    width = models.IntegerField()
    height = models.IntegerField()

    # Face embedding (stored as JSON array)
    embedding = models.JSONField(help_text="Face embedding vector")

    # Confidence score
    confidence = models.FloatField(null=True, blank=True)
    # Frontal face indicator (full front view)
    is_frontal = models.BooleanField(default=False)

    detected_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "face_detections"
        indexes = [
            models.Index(fields=["media_file"]),
            models.Index(fields=["person"]),
        ]

    def __str__(self):
        return f"Face in {self.media_file.original_filename}"
