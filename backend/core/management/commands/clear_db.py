"""
Django management command to clear all data except superusers
"""
from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from media.models import MediaFile, UploadSession, MediaCollection
from people.models import Person, FaceDetection
import os
from django.conf import settings

User = get_user_model()


class Command(BaseCommand):
    help = 'Clear all database data except superusers'

    def add_arguments(self, parser):
        parser.add_argument(
            '--confirm',
            action='store_true',
            help='Confirm deletion (required to actually delete)',
        )

    def handle(self, *args, **options):
        if not options['confirm']:
            self.stdout.write(
                self.style.WARNING(
                    'This will delete ALL data except superusers!\n'
                    'Run with --confirm to proceed.'
                )
            )
            return

        self.stdout.write(self.style.WARNING('Starting database cleanup...'))

        # Get superuser IDs to preserve
        superusers = User.objects.filter(is_admin=True)
        superuser_ids = list(superusers.values_list('id', flat=True))
        superuser_count = len(superuser_ids)

        self.stdout.write(f'Preserving {superuser_count} superuser(s)...')

        # Delete in order to respect foreign key constraints
        # 1. Face detections (references MediaFile and Person)
        face_count = FaceDetection.objects.count()
        FaceDetection.objects.all().delete()
        self.stdout.write(self.style.SUCCESS(f'Deleted {face_count} face detections'))

        # 2. People (references FaceDetection, but we already deleted those)
        person_count = Person.objects.count()
        Person.objects.all().delete()
        self.stdout.write(self.style.SUCCESS(f'Deleted {person_count} people'))

        # 3. Media collections (references MediaFile)
        collection_count = MediaCollection.objects.count()
        MediaCollection.objects.all().delete()
        self.stdout.write(self.style.SUCCESS(f'Deleted {collection_count} media collections'))

        # 4. Upload sessions (references MediaFile and User)
        session_count = UploadSession.objects.count()
        UploadSession.objects.all().delete()
        self.stdout.write(self.style.SUCCESS(f'Deleted {session_count} upload sessions'))

        # 5. Media files (references User)
        media_count = MediaFile.objects.count()
        
        # Delete associated files
        deleted_files = 0
        deleted_thumbnails = 0
        for media_file in MediaFile.objects.all():
            # Delete original file
            if os.path.exists(media_file.file_path):
                try:
                    os.remove(media_file.file_path)
                    deleted_files += 1
                except Exception as e:
                    self.stdout.write(self.style.WARNING(f'Could not delete file {media_file.file_path}: {e}'))
            
            # Delete thumbnail
            if os.path.exists(media_file.thumbnail_path):
                try:
                    os.remove(media_file.thumbnail_path)
                    deleted_thumbnails += 1
                except Exception as e:
                    self.stdout.write(self.style.WARNING(f'Could not delete thumbnail {media_file.thumbnail_path}: {e}'))
        
        MediaFile.objects.all().delete()
        self.stdout.write(self.style.SUCCESS(f'Deleted {media_count} media files'))
        self.stdout.write(self.style.SUCCESS(f'Deleted {deleted_files} original files from disk'))
        self.stdout.write(self.style.SUCCESS(f'Deleted {deleted_thumbnails} thumbnails from disk'))

        # 6. Regular users (keep superusers)
        regular_users = User.objects.exclude(id__in=superuser_ids)
        user_count = regular_users.count()
        regular_users.delete()
        self.stdout.write(self.style.SUCCESS(f'Deleted {user_count} regular users'))

        self.stdout.write(self.style.SUCCESS(
            f'\nDatabase cleanup complete!\n'
            f'Preserved {superuser_count} superuser(s).\n'
            f'Deleted all other data.'
        ))

