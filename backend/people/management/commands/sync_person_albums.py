"""
Create/update albums for all persons with 2+ media files.
Removes stale albums for deleted persons.

Usage:
    python manage.py sync_person_albums
    python manage.py sync_person_albums --min-media 1   # include singletons
    python manage.py sync_person_albums --dry-run
"""
from django.core.management.base import BaseCommand
from django.db.models import Count
from people.models import Person
from people.tasks import sync_person_album
from media.models import MediaCollection


class Command(BaseCommand):
    help = "Create or update albums for all detected persons"

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run", action="store_true",
            help="Show what would be done without modifying anything",
        )
        parser.add_argument(
            "--min-media", type=int, default=2,
            help="Minimum media files to create an album (default: 2)",
        )

    def handle(self, *args, **options):
        dry_run = options["dry_run"]
        min_media = options["min_media"]

        persons = Person.objects.annotate(
            media_count=Count('faces__media_file_id', distinct=True)
        ).filter(media_count__gte=min_media).order_by('-media_count')

        total = persons.count()
        self.stdout.write(f"Found {total} persons with {min_media}+ media files")

        if dry_run:
            for p in persons:
                self.stdout.write(
                    f"  Person {p.id} \"{p.name or 'unnamed'}\": {p.media_count} media"
                )
            self.stdout.write(self.style.WARNING(f"[DRY RUN] Would create/update {total} albums"))
            return

        created = 0
        updated = 0
        for p in persons:
            token = f"person_album:{p.id}"
            existed = MediaCollection.objects.filter(description__icontains=token).exists()
            sync_person_album(p)
            if existed:
                updated += 1
            else:
                created += 1

        # Clean up albums for persons that no longer exist or have < min_media
        stale = MediaCollection.objects.filter(
            description__icontains="person_album:"
        ).exclude(
            description__regex=r"person_album:(" + "|".join(
                str(p.id) for p in persons
            ) + r")" if persons.exists() else "."
        )
        stale_count = stale.count()
        if stale_count > 0:
            stale.delete()

        self.stdout.write(
            self.style.SUCCESS(
                f"Done: {created} created, {updated} updated, {stale_count} stale albums removed"
            )
        )
