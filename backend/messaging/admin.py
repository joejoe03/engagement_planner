from django.contrib import admin

from .models import WhatsAppMessage, WhatsAppSession, WhatsAppWebhookEvent


@admin.register(WhatsAppSession)
class WhatsAppSessionAdmin(admin.ModelAdmin):
    list_display = ("user", "phone_number", "status", "last_connected_at")
    exclude = ("api_key_encrypted",)  # never show the key


@admin.register(WhatsAppMessage)
class WhatsAppMessageAdmin(admin.ModelAdmin):
    list_display = ("invitation", "event", "sender_user", "status", "attempts", "queued_at", "sent_at")
    list_filter = ("event", "status", "sender_user")


@admin.register(WhatsAppWebhookEvent)
class WhatsAppWebhookEventAdmin(admin.ModelAdmin):
    list_display = ("event_type", "session", "signature_valid", "received_at", "processed_at")
    list_filter = ("event_type", "signature_valid")
