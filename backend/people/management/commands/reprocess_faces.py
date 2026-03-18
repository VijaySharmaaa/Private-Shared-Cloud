"""
Management command to delete all face detections and re-process all images and videos for face recognition
Usage: python manage.py reprocess_faces
"""
from django.core.management.base import BaseCommand
from people.models import FaceDetection, Person
from media.models import MediaFile
from people.tasks import process_face_recognition


class Command(BaseCommand):
    help = "Delete all face detections and re-process all images and videos for face recognition (full frontal faces only)"

    def add_arguments(self, parser):
        parser.add_argument(
            "--delete-people",
            action="store_true",
            help="Also delete all Person rows (clean slate)",
        )

    def handle(self, *args, **options):
        # Delete all face detections
        face_count = FaceDetection.objects.count()
        self.stdout.write(self.style.WARNING(f"Deleting {face_count} face detections..."))
        FaceDetection.objects.all().delete()
        self.stdout.write(self.style.SUCCESS(f"Deleted {face_count} face detections"))

        # Optionally delete all people
        if options["delete_people"]:
            person_count = Person.objects.count()
            self.stdout.write(self.style.WARNING(f"Deleting {person_count} people..."))
            Person.objects.all().delete()
            self.stdout.write(self.style.SUCCESS(f"Deleted {person_count} people"))

        # Get all processed image and video media files
        media_files = MediaFile.objects.filter(
            media_type__in=[MediaFile.MEDIA_TYPE_IMAGE, MediaFile.MEDIA_TYPE_VIDEO],
            is_processed=True
        ).order_by('id')

        total = media_files.count()
        image_count = media_files.filter(media_type=MediaFile.MEDIA_TYPE_IMAGE).count()
        video_count = media_files.filter(media_type=MediaFile.MEDIA_TYPE_VIDEO).count()
        
        self.stdout.write(f"Found {total} processed media files ({image_count} images, {video_count} videos)")
        self.stdout.write("Re-triggering face recognition for all media files...")
        self.stdout.write("(This will only process full frontal faces)")

        enqueued = 0
        for media_file in media_files:
            process_face_recognition.delay(media_file.id)
            enqueued += 1
            if enqueued % 100 == 0:
                self.stdout.write(f"Enqueued {enqueued}/{total} files...")

        self.stdout.write(
            self.style.SUCCESS(
                f"Enqueued face recognition for {enqueued} media files ({image_count} images, {video_count} videos). "
                "Check Celery worker logs for progress."
            )
        )

