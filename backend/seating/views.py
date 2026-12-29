import csv

from django.db import transaction
from django.db.models import Count
from django.http import Http404, HttpResponse
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.mixins import AuditedViewSetMixin
from audit.services import record
from events.models import EventMember
from events.permissions import EventScopedMixin
from events.viewsets import EventScopedModelViewSet
from guests.csvio import csv_safe
from guests.models import Guest

from . import services
from .exceptions import AnotherPlanApproved, InvalidPlanState, OverCapacity, PlanLocked
from .models import SeatAssignment, SeatingPlan, SeatingTable
from .serializers import (
    PlanInputSerializer,
    PlanRenameSerializer,
    SeatInputSerializer,
    TableSerializer,
    plan_list_row,
)

Status = SeatingPlan.Status


class TableViewSet(AuditedViewSetMixin, EventScopedModelViewSet):
    """/events/{event_id}/seating/tables/ : the venue's tables, shared by every plan of the event."""

    serializer_class = TableSerializer
    audit_type = "seating"
    audit_noun = "Table"
    audit_action_prefix = "seating.table"
    audit_fields = {"name": "name", "label": "label", "capacity": "capacity", "shape": "shape"}
    # Moving, turning and resizing in the 3D view is not logged: one rearrangement would bury everything else.

    def get_queryset(self):
        # A table id from another event is a 404 because of this filter.
        return SeatingTable.objects.filter(event_id=self.kwargs["event_id"]).order_by("name", "id")

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        response.data["results"].sort(key=lambda row: services.natural_key(row["name"]))
        return response

    def destroy(self, request, *args, **kwargs):
        table = self.get_object()
        if SeatAssignment.objects.filter(seating_table=table, seating_plan__status=Status.APPROVED).exists():
            raise PlanLocked("This table is used by the approved plan. Reopen the plan first.")
        return super().destroy(request, *args, **kwargs)


class PlanMixin(EventScopedMixin):
    def get_plan(self, pk) -> SeatingPlan:
        try:
            return SeatingPlan.objects.select_related("approved_by").get(pk=pk, event_id=self.kwargs["event_id"])
        except SeatingPlan.DoesNotExist:
            raise Http404

    def board(self, plan, status=200):
        plan.refresh_from_db()
        return Response(services.board(plan), status=status)

    def log(self, action, plan, detail=""):
        record(self.event, f"seating.{action}", actor=self.request.user, target_label=plan.name, detail=detail)

    def require_owner(self):
        if self.get_membership().role != EventMember.Role.OWNER:
            raise PermissionDenied("Only an owner can do this.")


class PlanListView(PlanMixin, APIView):
    """GET /events/{event_id}/seating/plans/      POST {"name": "...", "copy_from": "<plan id, optional>"}"""

    def get(self, request, event_id):
        plans = (
            SeatingPlan.objects.filter(event=self.event)
            .annotate(seated=Count("assignments"))
            .order_by("created_at", "id")
        )
        rows = [plan_list_row(p) for p in plans]
        return Response({"count": len(rows), "next": None, "previous": None, "results": rows})

    @transaction.atomic
    def post(self, request, event_id):
        data = PlanInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        plan = SeatingPlan.objects.create(event=self.event, name=data.validated_data["name"])
        detail = "Plan created"
        if source_id := data.validated_data.get("copy_from"):
            source = self.get_plan(source_id)  # 404 for another event's plan
            still_confirmed = services.confirmed_guests(self.event).values_list("pk", flat=True)
            copied = SeatAssignment.objects.filter(seating_plan=source, guest_id__in=still_confirmed)
            SeatAssignment.objects.bulk_create(
                [SeatAssignment(seating_plan=plan, seating_table_id=s.seating_table_id, guest_id=s.guest_id, chair=s.chair) for s in copied]
            )
            detail = f'Plan created as a copy of "{source.name}"'
        self.log("plan_created", plan, detail)
        return self.board(plan, status=201)


class PlanDetailView(PlanMixin, APIView):
    """GET (the whole board)  PATCH {"name": "..."}  DELETE  on /events/{event_id}/seating/plans/{id}/"""

    def get(self, request, event_id, pk):
        return self.board(self.get_plan(pk))

    def patch(self, request, event_id, pk):
        plan = self.get_plan(pk)
        data = PlanRenameSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        old, plan.name = plan.name, data.validated_data["name"].strip()
        plan.save(update_fields=["name"])
        if old != plan.name:
            self.log("plan_renamed", plan, f'Renamed from "{old}"')
        return self.board(plan)

    def delete(self, request, event_id, pk):
        plan = self.get_plan(pk)
        if plan.status == Status.APPROVED:
            raise PlanLocked("This plan is approved. Reopen it before deleting it.")
        name = plan.name
        plan.delete()
        record(self.event, "seating.plan_deleted", actor=request.user, target_label=name, detail="Plan deleted")
        return Response(status=204)


class PlanSeatsView(PlanMixin, APIView):
    """POST .../plans/{id}/seats/  {"guest_id", "table_id" (null = unseat), "with_household": false}"""

    def post(self, request, event_id, pk):
        plan = self.get_plan(pk)
        data = SeatInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        guest = Guest.objects.filter(event=self.event, pk=data.validated_data["guest_id"]).first()
        if guest is None:
            raise Http404
        table = None
        if table_id := data.validated_data["table_id"]:
            table = SeatingTable.objects.filter(event=self.event, pk=table_id).first()
            if table is None:
                raise Http404
        services.seat_guest(plan, guest, table, data.validated_data["with_household"], request.user)
        return self.board(plan)


def _check_no_overflow(plan):
    over = services.board(plan)["stats"]["over_capacity"]
    if over:
        raise OverCapacity(f"{over} table{'s are' if over != 1 else ' is'} over capacity. Fix that first.")


class PlanSubmitView(PlanMixin, APIView):
    """POST .../plans/{id}/submit/ : ask an owner to approve this draft."""

    @transaction.atomic
    def post(self, request, event_id, pk):
        plan = self.get_plan(pk)
        if plan.status != Status.DRAFT:
            raise InvalidPlanState("Only a draft can be submitted.")
        _check_no_overflow(plan)
        plan.status = Status.SUBMITTED
        plan.save(update_fields=["status"])
        self.log("plan_submitted", plan, "Submitted for approval")
        return self.board(plan)


class PlanApproveView(PlanMixin, APIView):
    """POST .../plans/{id}/approve/ : owners only. Only one plan can be approved at a time."""

    @transaction.atomic
    def post(self, request, event_id, pk):
        self.require_owner()
        plan = self.get_plan(pk)
        if plan.status == Status.APPROVED:
            raise InvalidPlanState("This plan is already approved.")
        if SeatingPlan.objects.select_for_update().filter(event=self.event, status=Status.APPROVED).exists():
            raise AnotherPlanApproved
        _check_no_overflow(plan)
        plan.status = Status.APPROVED
        plan.approved_by = request.user
        plan.approved_at = timezone.now()
        plan.save(update_fields=["status", "approved_by", "approved_at"])
        self.log("plan_approved", plan, "Plan approved")
        return self.board(plan)


class PlanReopenView(PlanMixin, APIView):
    """POST .../plans/{id}/reopen/ : back to a draft. A submitted plan can be withdrawn by an editor; an approved one only by an owner."""

    @transaction.atomic
    def post(self, request, event_id, pk):
        plan = self.get_plan(pk)
        if plan.status == Status.DRAFT:
            raise InvalidPlanState("This plan is already a draft.")
        if plan.status == Status.APPROVED:
            self.require_owner()
        plan.status = Status.DRAFT
        plan.approved_by = None
        plan.approved_at = None
        plan.save(update_fields=["status", "approved_by", "approved_at"])
        self.log("plan_reopened", plan, "Plan reopened as a draft")
        return self.board(plan)


class PlanExportView(PlanMixin, APIView):
    """GET .../plans/{id}/export/ : one row per guest, by table, then the guests still without a seat."""

    def get(self, request, event_id, pk):
        plan = self.get_plan(pk)
        data = services.board(plan)
        households = {str(pk): name for pk, name in self.event.households.values_list("id", "name")}
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = 'attachment; filename="seating-plan.csv"'
        writer = csv.writer(response)
        writer.writerow(["table", "table_label", "guest", "household", "plan", "plan_status"])
        for table in data["tables"]:
            for guest in table["guests"]:
                household = households.get(guest["household_id"] or "", "")
                writer.writerow([csv_safe(table["name"]), csv_safe(table["label"]), csv_safe(guest["name"]), csv_safe(household), csv_safe(plan.name), plan.status])
        for guest in data["unseated"]:
            writer.writerow(["(no table)", "", csv_safe(guest["name"]), csv_safe(guest["household_name"]), csv_safe(plan.name), plan.status])
        return response
