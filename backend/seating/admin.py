from django.contrib import admin

from .models import SeatAssignment, SeatingPlan, SeatingTable


@admin.register(SeatingTable)
class SeatingTableAdmin(admin.ModelAdmin):
    list_display = ("name", "event", "capacity")
    list_filter = ("event",)


class SeatAssignmentInline(admin.TabularInline):
    model = SeatAssignment
    extra = 0


@admin.register(SeatingPlan)
class SeatingPlanAdmin(admin.ModelAdmin):
    list_display = ("name", "event", "status", "approved_by", "approved_at")
    list_filter = ("event", "status")
    inlines = [SeatAssignmentInline]


@admin.register(SeatAssignment)
class SeatAssignmentAdmin(admin.ModelAdmin):
    list_display = ("guest", "seating_table", "seating_plan")
    list_filter = ("seating_plan",)
