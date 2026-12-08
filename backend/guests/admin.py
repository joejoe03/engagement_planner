from django.contrib import admin

from .models import Guest, GuestCategory, Household


@admin.register(GuestCategory)
class GuestCategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "event")
    list_filter = ("event",)


@admin.register(Household)
class HouseholdAdmin(admin.ModelAdmin):
    list_display = ("name", "event", "representative")
    list_filter = ("event",)


@admin.register(Guest)
class GuestAdmin(admin.ModelAdmin):
    list_display = ("name", "event", "household", "category", "phone", "rsvp_status")
    list_filter = ("event", "affiliation", "rsvp_status", "category")
    search_fields = ("name", "phone")
