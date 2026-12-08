from django.contrib import admin

from .models import Event, EventMember


class EventMemberInline(admin.TabularInline):
    """Lets you add/edit members directly on the Event page."""

    model = EventMember
    extra = 1  # show one empty row for adding a member


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ("name", "starts_at", "venue", "timezone", "created_by")
    search_fields = ("name", "venue")
    inlines = [EventMemberInline]


@admin.register(EventMember)
class EventMemberAdmin(admin.ModelAdmin):
    list_display = ("user", "event", "role", "sends_for", "is_default_sender")
    list_filter = ("role", "sends_for")
