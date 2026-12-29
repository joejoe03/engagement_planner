"""Seating rules, kept out of the views.

  * Only guests who answered ATTENDING can sit anywhere. A guest who stops attending loses their seat.
  * A guest has one seat per plan, and a table never holds more than its capacity.
  * Seats can only change while the plan is a DRAFT. Submitted and approved plans are locked.
  * Moving one guest can bring along the rest of their (attending, unseated) household, all or nothing.
"""

import re

from django.db import transaction
from django.db.models import Count

from audit.models import AuditLog
from audit.services import record
from guests.models import Guest

from . import layout
from .exceptions import GuestNotConfirmed, PlanLocked, TableFull
from .models import SeatAssignment, SeatingPlan, SeatingTable


def natural_key(text: str):
    """'Table 2' sorts before 'Table 10'."""
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", text)]


def confirmed_guests(event):
    return Guest.objects.filter(event=event, rsvp_status=Guest.RsvpStatus.ATTENDING)


def board(plan: SeatingPlan) -> dict:
    """Everything the seating screen needs for one plan, in one answer."""
    tables = list(SeatingTable.objects.filter(event_id=plan.event_id))
    seats = SeatAssignment.objects.filter(seating_plan=plan).select_related("guest")
    by_table: dict = {}
    seated_ids = set()
    for seat in sorted(seats, key=lambda s: natural_key(s.guest.name)):
        by_table.setdefault(seat.seating_table_id, []).append(seat)
        seated_ids.add(seat.guest_id)

    def person(guest):
        return {"id": str(guest.id), "name": guest.name, "is_child": guest.is_child, "household_id": str(guest.household_id) if guest.household_id else None}

    def table_row(t):
        seats_here = by_table.get(t.id, [])
        chairs = layout.resolve_chairs(seats_here, t.capacity)
        return {
            "id": str(t.id),
            "name": t.name,
            "label": t.label,
            "capacity": t.capacity,
            "shape": t.shape,
            "x": t.x,
            "z": t.z,
            "rotation": t.rotation,
            "length": t.length,
            "width": t.width,
            "guests": [{**person(s.guest), "chair": chairs[s.id]} for s in seats_here],
        }

    table_rows = [table_row(t) for t in sorted(tables, key=lambda t: natural_key(t.name))]
    unseated = [
        {**person(g), "household_name": g.household.name if g.household else ""}
        for g in confirmed_guests(plan.event).exclude(pk__in=seated_ids).select_related("household").order_by("name", "id")
    ]
    confirmed = confirmed_guests(plan.event).count()
    return {
        "plan": plan_summary(plan),
        "tables": table_rows,
        "unseated": unseated,
        "stats": {
            "confirmed": confirmed,
            "seated": len(seated_ids),
            "unseated": len(unseated),
            "over_capacity": sum(1 for t in table_rows if len(t["guests"]) > t["capacity"]),
        },
    }


def plan_summary(plan: SeatingPlan) -> dict:
    return {
        "id": str(plan.id),
        "name": plan.name,
        "status": plan.status,
        "approved_by_name": (plan.approved_by.full_name or plan.approved_by.username) if plan.approved_by else "",
        "approved_at": plan.approved_at,
        "created_at": plan.created_at,
    }


def plan_stats(plan: SeatingPlan) -> dict:
    """Numbers for the dashboard."""
    counts = dict(
        SeatAssignment.objects.filter(seating_plan=plan).values_list("seating_table_id").annotate(n=Count("id"))
    )
    capacities = dict(SeatingTable.objects.filter(event_id=plan.event_id).values_list("id", "capacity"))
    seated = SeatAssignment.objects.filter(seating_plan=plan, guest__rsvp_status=Guest.RsvpStatus.ATTENDING).count()
    return {
        "confirmed": confirmed_guests(plan.event).count(),
        "seated": seated,
        "over_capacity": sum(1 for table_id, n in counts.items() if n > capacities.get(table_id, 0)),
    }


def current_plan(event):
    """The plan the dashboard talks about: the approved one, else the newest."""
    plans = SeatingPlan.objects.filter(event=event)
    return plans.filter(status=SeatingPlan.Status.APPROVED).first() or plans.order_by("-created_at", "-id").first()


def settle_chairs(plan: SeatingPlan, table: SeatingTable) -> set[int]:
    """Write down the chair of everyone at `table`, so later changes do not shuffle them. Returns the used ones."""
    seats = list(SeatAssignment.objects.filter(seating_plan=plan, seating_table=table))
    chairs = layout.resolve_chairs(seats, table.capacity)
    moved = [s for s in seats if s.chair != chairs[s.id]]
    for seat in moved:
        seat.chair = chairs[seat.id]
    SeatAssignment.objects.bulk_update(moved, ["chair"])
    return set(chairs.values())


@transaction.atomic
def seat_guest(plan: SeatingPlan, guest: Guest, table: SeatingTable | None, with_household: bool, actor) -> None:
    """Seat `guest` at `table` (None = take their seat away). Raises if it is not allowed."""
    plan = SeatingPlan.objects.select_for_update().get(pk=plan.pk)  # one change at a time per plan
    if plan.status != SeatingPlan.Status.DRAFT:
        raise PlanLocked
    if guest.rsvp_status != Guest.RsvpStatus.ATTENDING:
        raise GuestNotConfirmed

    existing = {s.guest_id: s for s in SeatAssignment.objects.filter(seating_plan=plan).select_related("seating_table")}

    def log(person, action, detail):
        record(plan.event, f"seating.{action}", actor=actor, target_label=person.name, detail=detail)

    if table is None:
        seat = existing.get(guest.id)
        if seat:
            settle_chairs(plan, seat.seating_table)
            seat.delete()
            log(guest, "unseated", f"Removed from {seat.seating_table.name}")
        return

    movers = [guest]
    if with_household and guest.household_id:
        movers += [
            g
            for g in confirmed_guests(plan.event).filter(household_id=guest.household_id).exclude(pk=guest.pk).order_by("name", "id")
            if g.id not in existing  # household members who are already seated stay where they are
        ]
    mover_ids = {g.id for g in movers}
    others_at_table = sum(1 for s in existing.values() if s.seating_table_id == table.id and s.guest_id not in mover_ids)
    if others_at_table + len(movers) > table.capacity:
        free = max(table.capacity - others_at_table, 0)
        raise TableFull(f"{table.name} has {free} free seat{'s' if free != 1 else ''}, but {len(movers)} need{'s' if len(movers) == 1 else ''} one.")

    used = settle_chairs(plan, table)
    free_chairs = (n for n in range(table.capacity) if n not in used)
    for person in movers:
        seat = existing.get(person.id)
        if seat and seat.seating_table_id == table.id:
            continue
        if seat:
            old = seat.seating_table.name
            settle_chairs(plan, seat.seating_table)
            seat.seating_table = table
            seat.chair = next(free_chairs)
            seat.save(update_fields=["seating_table", "chair"])
            log(person, "moved", f"Moved from {old} to {table.name}")
        else:
            SeatAssignment.objects.create(seating_plan=plan, seating_table=table, guest=person, chair=next(free_chairs))
            log(person, "seated", f"Seated at {table.name}")


def release_seats(guest: Guest) -> int:
    """A guest who is no longer attending gives up their seat in every plan. Returns how many were freed."""
    seats = SeatAssignment.objects.filter(guest=guest).select_related("seating_table", "seating_plan")
    freed = [(s.seating_table.name, s.seating_plan.name) for s in seats]
    if not freed:
        return 0
    seats.delete()
    for table_name, plan_name in freed:
        record(
            guest.event_id,
            "seating.released",
            kind=AuditLog.ActorKind.SYSTEM,
            target_label=guest.name,
            detail=f"Seat at {table_name} released in \"{plan_name}\": no longer attending",
        )
    return len(freed)
