"""The sending loop behind `python manage.py send_messages`.

One process does all the sending, so the pace rules can't be broken by two things running at once:
  * at most PER_MINUTE messages per WhatsApp number in any 60 seconds,
  * at least MIN_GAP seconds between two messages from the same number (spread, not bursts),
  * numbers send in parallel: six numbers can send 60 a minute together.
A failed message is marked FAILED and left for an admin to resend. Only "slow down" answers from
WaSender are waited out and tried again, because nothing was sent.
"""

import logging
import threading
import time
from datetime import timedelta

from django.db import connection, transaction
from django.utils import timezone

from audit.services import record
from invitations.models import Invitation

from . import crypto, wasender
from .models import WhatsAppMessage, WhatsAppSession
from .services import build_text, is_connected

log = logging.getLogger(__name__)

# Only one sender may run at a time, however many processes try to start one (the dev server
# starts one itself, and `manage.py send_messages` may be running too). Postgres hands this
# "advisory lock" to the first taker; it is released when that process's connection closes.
LOCK_ID = 7_346_201
PER_MINUTE = 10
MIN_GAP = 6  # seconds. 60 / 10
MAX_ERROR = 300


def run_pass(per_minute=PER_MINUTE, min_gap=MIN_GAP, cooldowns=None) -> int:
    """Sends at most one message per number. Returns how many were attempted."""
    cooldowns = {} if cooldowns is None else cooldowns
    now = timezone.now()
    attempted = 0
    session_ids = (
        WhatsAppMessage.objects.filter(status=WhatsAppMessage.Status.QUEUED).values_list("session_id", flat=True).distinct()
    )
    for session_id in session_ids:
        if cooldowns.get(session_id, now) > now:
            continue
        recent = WhatsAppMessage.objects.filter(session_id=session_id, attempted_at__gt=now - timedelta(seconds=60))
        if recent.count() >= per_minute:
            continue
        last = recent.order_by("-attempted_at").first()
        if last and (now - last.attempted_at).total_seconds() < min_gap:
            continue
        if _send_next(session_id, cooldowns):
            attempted += 1
    return attempted


def _send_next(session_id, cooldowns) -> bool:
    with transaction.atomic():
        message = (
            WhatsAppMessage.objects.select_for_update(skip_locked=True, of=("self",))
            .select_related("invitation", "invitation__guest", "invitation__event", "session")
            .filter(session_id=session_id, status=WhatsAppMessage.Status.QUEUED)
            .order_by("queued_at", "id")
            .first()
        )
        if message is None:
            return False
        message.attempted_at = timezone.now()
        message.attempts += 1
        _deliver(message, cooldowns)
        message.save()
        return True


def _fail(message, reason):
    message.status = WhatsAppMessage.Status.FAILED
    message.last_error = reason[:MAX_ERROR]
    record(
        message.event_id,
        "whatsapp.failed",
        target_label=message.invitation.guest.name,
        detail=f"Message failed: {message.last_error}",
    )


def _deliver(message, cooldowns):
    invitation, session = message.invitation, message.session
    if invitation.status == Invitation.Status.REVOKED:
        return _fail(message, "The invitation link was revoked before it was sent.")
    if not is_connected(session):
        return _fail(message, "This number is not connected to WhatsApp. Reconnect it, then resend.")
    try:
        api_key = crypto.decrypt(session.api_key_encrypted)
        external_id = wasender.send_text(api_key, invitation.guest.phone, build_text(invitation))
    except wasender.WaSenderRateLimited as exc:
        # Nothing was sent: keep it queued and leave this number alone for a while.
        message.attempts -= 1
        cooldowns[message.session_id] = timezone.now() + timedelta(seconds=exc.retry_after)
        return
    except (wasender.WaSenderError, ValueError) as exc:
        return _fail(message, str(exc))
    except Exception:  # never let one bad message stop the loop, and never log the key
        log.exception("Unexpected error while sending message %s", message.pk)
        return _fail(message, "Unexpected error while sending.")

    message.status = WhatsAppMessage.Status.SENT
    message.sent_at = timezone.now()
    message.last_error = ""
    message.wasender_message_id = external_id[:100]
    if invitation.sent_at is None:
        invitation.sent_at = message.sent_at
    if invitation.status == Invitation.Status.CREATED:
        invitation.status = Invitation.Status.SENT
    invitation.save(update_fields=["status", "sent_at"])


def try_lock() -> bool:
    """True if this process is now the only sender (or already was)."""
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_try_advisory_lock(%s)", [LOCK_ID])
        return bool(cursor.fetchone()[0])


def release_lock() -> None:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_advisory_unlock_all()")


def run_loop(per_minute=PER_MINUTE, min_gap=MIN_GAP, interval=1.0, on_sent=None, stop=None) -> None:
    """Sends until `stop` (a threading.Event) is set. The caller must hold the lock."""
    cooldowns: dict = {}
    while not (stop and stop.is_set()):
        attempted = run_pass(per_minute=per_minute, min_gap=min_gap, cooldowns=cooldowns)
        if attempted and on_sent:
            on_sent(attempted)
        time.sleep(interval)


def start_background_sender() -> threading.Thread:
    """Used by the dev server so messages go out without a second terminal.

    If another process already is the sender, this one waits and takes over if that one stops.
    """

    def work():
        while True:
            try:
                if try_lock():
                    log.info("WhatsApp sender started.")
                    run_loop()
            except Exception:  # keep going: a database hiccup must not end sending for good
                log.exception("WhatsApp sender stopped unexpectedly; restarting in 10 seconds.")
                connection.close()
            time.sleep(10)

    thread = threading.Thread(target=work, name="whatsapp-sender", daemon=True)
    thread.start()
    return thread
