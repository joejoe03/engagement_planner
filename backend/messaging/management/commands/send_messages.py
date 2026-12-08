from django.core.management.base import BaseCommand

from messaging import sender


class Command(BaseCommand):
    help = (
        "Sends queued WhatsApp messages, at most 10 a minute per number. In development the dev server "
        "already does this by itself; run this for production or to send once."
    )

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="do one pass and exit (for tests or cron)")
        parser.add_argument("--interval", type=float, default=1.0, help="seconds to wait between passes")
        parser.add_argument("--per-minute", type=int, default=sender.PER_MINUTE)
        parser.add_argument("--min-gap", type=int, default=sender.MIN_GAP, help="seconds between two messages of one number")

    def handle(self, *args, once, interval, per_minute, min_gap, **options):
        if not sender.try_lock():
            self.stdout.write("Another sender is already running (the dev server sends by itself). Nothing to do.")
            return
        if once:
            sent = sender.run_pass(per_minute=per_minute, min_gap=min_gap)
            self.stdout.write(f"Attempted {sent} message(s).")
            return
        self.stdout.write("Sending queued WhatsApp messages. Press Ctrl+C to stop.")
        try:
            sender.run_loop(
                per_minute=per_minute,
                min_gap=min_gap,
                interval=interval,
                on_sent=lambda n: self.stdout.write(f"Attempted {n} message(s)."),
            )
        except KeyboardInterrupt:
            self.stdout.write("Stopped.")
