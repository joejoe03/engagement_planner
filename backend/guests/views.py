import uuid

from django.db.models import Count, Prefetch
from django.http import HttpResponse
from rest_framework import serializers, status
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.mixins import AuditedViewSetMixin
from audit.services import record
from events.permissions import EventScopedMixin
from events.viewsets import EventScopedModelViewSet

from . import csvio
from .models import Guest, GuestCategory, Household
from .serializers import (
    CategorySerializer,
    GuestSerializer,
    HouseholdDetailSerializer,
    HouseholdSerializer,
)


class CategoryViewSet(EventScopedModelViewSet):
    """/events/{event_id}/categories/"""

    serializer_class = CategorySerializer

    def get_queryset(self):
        return GuestCategory.objects.filter(event_id=self.kwargs["event_id"]).order_by("name", "id")


class HouseholdViewSet(AuditedViewSetMixin, EventScopedModelViewSet):
    """/events/{event_id}/households/"""

    audit_type = "household"
    audit_fields = {"name": "name", "representative_id": "representative"}

    def get_serializer_class(self):
        # Detail responses list the members; the list and create responses do not.
        if self.action in ("retrieve", "partial_update"):
            return HouseholdDetailSerializer
        return HouseholdSerializer

    def get_queryset(self):
        queryset = (
            Household.objects.filter(event_id=self.kwargs["event_id"])
            .annotate(member_count=Count("guests"))
            .order_by("name", "id")
        )
        if self.action in ("retrieve", "partial_update"):
            queryset = queryset.prefetch_related(Prefetch("guests", queryset=Guest.objects.order_by("name", "id")))
        return queryset


def _uuid_param(request, name: str):
    value = request.query_params.get(name)
    if not value:
        return None
    try:
        return uuid.UUID(value)
    except ValueError:
        raise serializers.ValidationError({name: ["Not a valid id."]})


def _choice_param(request, name: str, choices):
    value = request.query_params.get(name)
    if not value:
        return None
    if value not in choices:
        raise serializers.ValidationError({name: [f"Must be one of: {', '.join(choices)}."]})
    return value


class GuestViewSet(AuditedViewSetMixin, EventScopedModelViewSet):
    """/events/{event_id}/guests/

    Filters: ?search= (name, phone)  ?category=<id>  ?household=<id>
             ?affiliation=BRIDE  ?rsvp_status=PENDING  ?ordering=name|-name|age|rsvp_status
    """

    serializer_class = GuestSerializer
    audit_type = "guest"
    audit_fields = {
        "name": "name",
        "phone": "phone number",
        "age": "age",
        "affiliation": "side",
        "category_id": "category",
        "household_id": "household",
    }
    filter_backends = [SearchFilter, OrderingFilter]
    search_fields = ["name", "phone"]
    ordering_fields = ["name", "age", "affiliation", "rsvp_status"]
    ordering = ["name", "id"]

    def get_queryset(self):
        queryset = Guest.objects.filter(event_id=self.kwargs["event_id"])
        request = self.request
        if category := _uuid_param(request, "category"):
            queryset = queryset.filter(category_id=category)
        if household := _uuid_param(request, "household"):
            queryset = queryset.filter(household_id=household)
        if affiliation := _choice_param(request, "affiliation", Guest.Affiliation.values):
            queryset = queryset.filter(affiliation=affiliation)
        if rsvp_status := _choice_param(request, "rsvp_status", Guest.RsvpStatus.values):
            queryset = queryset.filter(rsvp_status=rsvp_status)
        return queryset


class GuestImportView(EventScopedMixin, APIView):
    """POST /events/{event_id}/guests/import/?dry_run=true  (multipart, field "file")."""

    parser_classes = [MultiPartParser]

    def post(self, request, event_id):
        upload = request.FILES.get("file")
        if upload is None:
            raise serializers.ValidationError({"file": ["Attach a CSV file in the 'file' field."]})
        dry_run = request.query_params.get("dry_run", "").lower() in ("1", "true", "yes")

        try:
            result = csvio.run_import(self.event, upload, dry_run)
        except csvio.UploadProblem as problem:
            raise serializers.ValidationError({"file": [str(problem)]})

        if result.errors:
            rows = len({e["row"] for e in result.errors})
            return Response(
                {
                    "code": "import_invalid",
                    "detail": f"{rows} row{'s' if rows != 1 else ''} {'have' if rows != 1 else 'has'} problems. Nothing was imported.",
                    "errors": result.errors,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        if result.created and not dry_run:
            record(
                self.event,
                "guest.imported",
                actor=request.user,
                target_label="CSV file",
                detail=f"Imported {result.created} guest{'s' if result.created != 1 else ''}",
            )
        return Response({"created": result.created, "errors": []})


class GuestExportView(EventScopedMixin, APIView):
    """GET /events/{event_id}/guests/export/ - every guest as a CSV download."""

    def get(self, request, event_id):
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = 'attachment; filename="guests.csv"'
        csvio.write_export(self.event, response)
        return response
