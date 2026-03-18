"""
Management command to delete all data associated with a user
Usage: python manage.py delete_user_data
"""
from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from media.models import MediaFile, UploadSession, MediaCollection
from people.models import FaceDetection, Person
import os

User = get_user_model()


class Command(BaseCommand):
    help = "Delete all data associated with a user by phone number"

    def add_arguments(self, parser):
        parser.add_argument(
            '--phone',
            type=str,
            help='Phone number of the user to delete (optional, will prompt if not provided)',
        )
        parser.add_argument(
            '--confirm',
            action='store_true',
            help='Skip confirmation prompt (use with caution)',
        )

    def handle(self, *args, **options):
        phone_number = options.get('phone')
        skip_confirm = options.get('confirm', False)

        # Get phone number if not provided
        if not phone_number:
            phone_number = input("Enter phone number: ").strip()
            if not phone_number:
                self.stdout.write(self.style.ERROR("Phone number is required"))
                return

        # Find user
        try:
            user = User.objects.get(phone_number=phone_number)
        except User.DoesNotExist:
            self.stdout.write(self.style.ERROR(f"User with phone number '{phone_number}' not found"))
            return

        # Show user info
        self.stdout.write("\n" + "="*60)
        self.stdout.write(f"USER INFORMATION")
        self.stdout.write("="*60)
        self.stdout.write(f"Phone Number: {user.phone_number}")
        self.stdout.write(f"Name: {user.name or '(not set)'}")
        self.stdout.write(f"Created At: {user.created_at}")
        self.stdout.write(f"Last Login: {user.last_login_at or '(never)'}")
        self.stdout.write(f"Is Admin: {user.is_admin}")
        self.stdout.write(f"Is Active: {user.is_active}")

        # Count user's data
        self.stdout.write("\n" + "="*60)
        self.stdout.write("DATA TO BE DELETED")
        self.stdout.write("="*60)

        media_files_count = MediaFile.objects.filter(uploaded_by=user).count()
        upload_sessions_count = UploadSession.objects.filter(user=user).count()
        collections_count = MediaCollection.objects.filter(created_by=user).count()
        
        # Count face detections through media files
        user_media_ids = MediaFile.objects.filter(uploaded_by=user).values_list('id', flat=True)
        face_detections_count = FaceDetection.objects.filter(media_file_id__in=user_media_ids).count()
        
        # Count persons that might be orphaned (only have faces from this user's media)
        persons_to_check = Person.objects.filter(faces__media_file_id__in=user_media_ids).distinct()
        persons_count = 0
        for person in persons_to_check:
            # Check if person has faces from other users' media
            other_faces = person.faces.exclude(media_file_id__in=user_media_ids)
            if not other_faces.exists():
                persons_count += 1

        self.stdout.write(f"Media Files: {media_files_count}")
        self.stdout.write(f"Upload Sessions: {upload_sessions_count}")
        self.stdout.write(f"Collections: {collections_count}")
        self.stdout.write(f"Face Detections: {face_detections_count}")
        self.stdout.write(f"Persons (orphaned): {persons_count}")
        self.stdout.write("="*60)

        # Confirmation
        if not skip_confirm:
            self.stdout.write(self.style.WARNING("\n⚠️  WARNING: This will permanently delete all data for this user!"))
            self.stdout.write("This includes:")
            self.stdout.write("  - All uploaded media files")
            self.stdout.write("  - All upload sessions")
            self.stdout.write("  - All collections created by this user")
            self.stdout.write("  - All face detections in their media")
            self.stdout.write("  - Persons that only appear in this user's media")
            self.stdout.write("  - Physical files (only if no other user has the same file)")
            self.stdout.write("\nThe user account itself will NOT be deleted.")
            
            confirm = input("\nType 'DELETE' to confirm: ").strip()
            if confirm != 'DELETE':
                self.stdout.write(self.style.WARNING("Deletion cancelled"))
                return

        # Delete data
        self.stdout.write("\n" + "="*60)
        self.stdout.write("DELETING DATA...")
        self.stdout.write("="*60)

        # 1. Delete collections (CASCADE will handle media_files relationship)
        deleted_collections = 0
        for collection in MediaCollection.objects.filter(created_by=user):
            collection.delete()
            deleted_collections += 1
        self.stdout.write(self.style.SUCCESS(f"✓ Deleted {deleted_collections} collections"))

        # 2. Delete face detections (before media files)
        deleted_faces = 0
        for face in FaceDetection.objects.filter(media_file_id__in=user_media_ids):
            face.delete()
            deleted_faces += 1
        self.stdout.write(self.style.SUCCESS(f"✓ Deleted {deleted_faces} face detections"))

        # 3. Delete orphaned persons (persons with no remaining faces)
        deleted_persons = 0
        for person in Person.objects.all():
            if not person.faces.exists():
                person.delete()
                deleted_persons += 1
        self.stdout.write(self.style.SUCCESS(f"✓ Deleted {deleted_persons} orphaned persons"))

        # 4. Delete media files and physical files
        deleted_media = 0
        deleted_physical_files = 0
        deleted_thumbnails = 0
        
        for media_file in MediaFile.objects.filter(uploaded_by=user):
            # Check if other users have files with the same SHA-256
            other_files_with_same_hash = MediaFile.objects.filter(
                sha256=media_file.sha256
            ).exclude(id=media_file.id)
            
            # Delete physical file only if no other user has it
            if not other_files_with_same_hash.exists():
                # Delete original file
                if os.path.exists(media_file.file_path):
                    try:
                        os.remove(media_file.file_path)
                        deleted_physical_files += 1
                    except Exception as e:
                        self.stdout.write(self.style.WARNING(f"  ⚠ Could not delete file: {media_file.file_path} - {e}"))
                
                # Delete thumbnail
                if hasattr(media_file, 'thumbnail_path') and os.path.exists(media_file.thumbnail_path):
                    try:
                        os.remove(media_file.thumbnail_path)
                        deleted_thumbnails += 1
                    except Exception as e:
                        self.stdout.write(self.style.WARNING(f"  ⚠ Could not delete thumbnail: {media_file.thumbnail_path} - {e}"))
            
            # Delete database record
            media_file.delete()
            deleted_media += 1

        self.stdout.write(self.style.SUCCESS(f"✓ Deleted {deleted_media} media file records"))
        self.stdout.write(self.style.SUCCESS(f"✓ Deleted {deleted_physical_files} physical files"))
        self.stdout.write(self.style.SUCCESS(f"✓ Deleted {deleted_thumbnails} thumbnails"))

        # 5. Delete upload sessions
        deleted_sessions = 0
        for session in UploadSession.objects.filter(user=user):
            # Delete temp file if exists
            if session.temp_file_path and os.path.exists(session.temp_file_path):
                try:
                    os.remove(session.temp_file_path)
                except Exception as e:
                    self.stdout.write(self.style.WARNING(f"  ⚠ Could not delete temp file: {session.temp_file_path} - {e}"))
            session.delete()
            deleted_sessions += 1
        self.stdout.write(self.style.SUCCESS(f"✓ Deleted {deleted_sessions} upload sessions"))

        # Summary
        self.stdout.write("\n" + "="*60)
        self.stdout.write(self.style.SUCCESS("DELETION COMPLETE"))
        self.stdout.write("="*60)
        self.stdout.write(f"Media Files: {deleted_media}")
        self.stdout.write(f"Physical Files: {deleted_physical_files}")
        self.stdout.write(f"Thumbnails: {deleted_thumbnails}")
        self.stdout.write(f"Upload Sessions: {deleted_sessions}")
        self.stdout.write(f"Collections: {deleted_collections}")
        self.stdout.write(f"Face Detections: {deleted_faces}")
        self.stdout.write(f"Persons: {deleted_persons}")
        self.stdout.write("\n" + "="*60)
        self.stdout.write(self.style.WARNING("Note: User account still exists. To delete the user account, use Django admin or another command."))
        self.stdout.write("="*60)

