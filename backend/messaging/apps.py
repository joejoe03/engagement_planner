import os
import sys

from django.apps import AppConfig


class MessagingConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'messaging'

    def ready(self):
        from django.conf import settings

        if not settings.WHATSAPP_AUTO_SEND or 'runserver' not in sys.argv:
            return
        # runserver starts twice when auto-reloading: the outer process only watches files, so
        # start the sender in the one that serves requests (RUN_MAIN), or with --noreload.
        if os.environ.get('RUN_MAIN') != 'true' and '--noreload' not in sys.argv:
            return
        from .sender import start_background_sender

        start_background_sender()
