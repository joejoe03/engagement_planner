import csv
import uuid
from datetime import timedelta

from django.db.models import Q
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import serializers
from rest_framework.generics import ListAPIView
from rest_framework.views import APIView

from events.permissions import EventScopedMixin
from guests.csvio import csv_safe

from .models import AuditLog
from .serializers import AuditLogSerializer
from .services import TYPES

EXPORT_LIMIT = 5000
MAX_DAYS = 3650


def filter_entries(request, event_id):
    """?search=  ?type=rsvp|invitation|seating|whatsapp|guest|team  ?actor=guest|system|<user id>  ?days=7"""
    params = request.query_params
    queryset = AuditLog.objects.filter(event_id=event_id).select_related("actor_user")

    if search := params.get("search", "").strip():
        queryset = queryset.filter(Q(target_label__icontains=search) | Q(detail__icontains=search))

    if kind := params.get("type"):
        if kind not in TYPES:
            raise serializers.ValidationError({"type": [f"Must be one of: {', '.join(TYPES)}."]})
        prefixes = ["guest.", "household."] if kind == "guest" else [f"{kind}."]
        condition = Q()
        for prefix in prefixes:
            condition |= Q(action__startswith=prefix)
        queryset = queryset.filter(condition)

    if actor := params.get("actor"):
        if actor == "guest":
            queryset = queryset.filter(actor_kind=AuditLog.ActorKind.GUEST)
        elif actor == "system":
            queryset = queryset.filter(actor_kind=AuditLog.ActorKind.SYSTEM)
        else:
            try:
                queryset = queryset.filter(actor_user_id=uuid.UUID(actor))
            except ValueError:
                raise serializers.ValidationError({"actor": ["Use guest, system or a user id."]})

    if days := params.get("days"):
        if not days.isdigit() or not 0 < int(days) <= MAX_DAYS:
            raise serializers.ValidationError({"days": ["Must be a whole number of days."]})
        queryset = queryset.filter(created_at__gte=timezone.now() - timedelta(days=int(days)))

    return queryset.order_by("-created_at", "-id")


class AuditLogListView(EventScopedMixin, ListAPIView):
    """GET /events/{event_id}/audit/ : read only. Entries cannot be added, edited or deleted through the API."""

    serializer_class = AuditLogSerializer

    def get_queryset(self):
        return filter_entries(self.request, self.kwargs["event_id"])


class AuditLogExportView(EventScopedMixin, APIView):
    """GET /events/{event_id}/audit/export/ : the same filters, as a CSV download (newest 5,000)."""

    def get(self, request, event_id):
        entries = filter_entries(request, event_id)[:EXPORT_LIMIT]
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = 'attachment; filename="audit-log.csv"'
        writer = csv.writer(response)
        writer.writerow(["when_utc", "actor", "type", "action", "what_changed", "target"])
        for entry in entries:
            serialized = AuditLogSerializer(entry).data
            actor = serialized["actor_name"] or AuditLog.ActorKind(entry.actor_kind).label
            writer.writerow(
                [
                    entry.created_at.strftime("%Y-%m-%d %H:%M:%S"),
                    csv_safe(actor),
                    entry.type,
                    entry.action,
                    csv_safe(entry.detail),
                    csv_safe(entry.target_label),
                ]
            )
        return response
