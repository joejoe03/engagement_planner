from django.contrib import admin

from .models import Invitation, RsvpResponse


@admin.register(Invitation)
class InvitationAdmin(admin.ModelAdmin):
    list_display = ("guest", "event", "sender_user", "status", "sent_at", "viewed_at")
    list_filter = ("event", "status", "sender_user")
    search_fields = ("guest__name", "guest__phone")
    readonly_fields = ("token_hash", "created_at")


@admin.register(RsvpResponse)
class RsvpResponseAdmin(admin.ModelAdmin):
    list_display = ("guest", "status", "changed_at", "changed_by_user")
    list_filter = ("status",)
