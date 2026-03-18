"""
Signals for core app
"""
from django.db.models.signals import pre_save
from django.dispatch import receiver
from .models import User


@receiver(pre_save, sender=User)
def validate_user(sender, instance, **kwargs):
    """Validate user before saving"""
    instance.clean()

