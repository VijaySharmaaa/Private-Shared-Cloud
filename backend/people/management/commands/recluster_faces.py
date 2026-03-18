"""
Management command to re-cluster all faces and merge duplicate Person entities
Usage: python manage.py recluster_faces [--reset] [--keep-people]
"""
from django.core.management.base import BaseCommand
from people.tasks import refine_people_clusters
from people.models import FaceDetection, Person


class Command(BaseCommand):
    help = "Re-cluster all faces and merge duplicate Person entities"

    def add_arguments(self, parser):
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Reset all face-to-person assignments before re-clustering (fresh start)",
        )
        parser.add_argument(
            "--keep-people",
            action="store_true",
            help="When using --reset, keep existing Person rows (not recommended).",
        )

    def handle(self, *args, **options):
        if options["reset"]:
            self.stdout.write(self.style.WARNING("Resetting all face-to-person assignments..."))
            FaceDetection.objects.all().update(person=None)

            if not options["keep_people"]:
                Person.objects.all().delete()
                self.stdout.write(self.style.WARNING("Deleted all Person rows (clean slate)."))
            else:
                self.stdout.write(self.style.WARNING("Keeping existing Person rows (--keep-people)."))

            self.stdout.write(self.style.SUCCESS("Reset complete. Starting fresh clustering..."))

        self.stdout.write("Starting face re-clustering...")
        result = refine_people_clusters()  # run synchronously
        self.stdout.write(self.style.SUCCESS(f"Re-clustering complete: {result}"))
