import math

from django.db import transaction
from django.db.models import Count
from rest_framework import serializers

from events.models import Event

from . import layout
from .models import SeatAssignment, SeatingPlan, SeatingTable


class MetresField(serializers.FloatField):
    """A float that is a real number: "nan" would slip past min/max and break the JSON answer."""

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if not math.isfinite(value):
            self.fail("invalid")
        return value


class TableSerializer(serializers.ModelSerializer):
    capacity = serializers.IntegerField(min_value=1, max_value=100)
    x = MetresField(min_value=-layout.MAX_X, max_value=layout.MAX_X, required=False)
    z = MetresField(min_value=-layout.MAX_Z, max_value=layout.MAX_Z, required=False)
    rotation = MetresField(min_value=-360, max_value=360, required=False)
    length = MetresField(min_value=0.6, max_value=12, required=False, allow_null=True)
    width = MetresField(min_value=0.6, max_value=12, required=False, allow_null=True)

    class Meta:
        model = SeatingTable
        fields = ["id", "name", "label", "capacity", "shape", "x", "z", "rotation", "length", "width"]
        read_only_fields = ["id"]

    def validate_name(self, value):
        value = value.strip()
        others = SeatingTable.objects.filter(event=self.context["event"], name__iexact=value)
        if self.instance:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError("There is already a table with this name.")
        return value

    def validate_capacity(self, value):
        if self.instance:
            counts = SeatAssignment.objects.filter(seating_table=self.instance).values("seating_plan").annotate(n=Count("id"))
            most = max((row["n"] for row in counts), default=0)
            if value < most:
                raise serializers.ValidationError(f"{most} guests are already seated here in one of the plans. Move them first.")
        return value

    @transaction.atomic
    def create(self, validated_data):
        event = self.context["event"]
        if "x" not in validated_data or "z" not in validated_data:
            Event.objects.select_for_update().get(pk=event.pk)  # two new tables must not pick the same spot
            taken = SeatingTable.objects.filter(event=event).values_list("x", "z")
            validated_data["x"], validated_data["z"] = layout.next_spot(taken)
        return SeatingTable.objects.create(event=event, **validated_data)


class PlanInputSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    copy_from = serializers.UUIDField(required=False, allow_null=True)

    def validate_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("This field may not be blank.")
        return value


class PlanRenameSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)


class SeatInputSerializer(serializers.Serializer):
    guest_id = serializers.UUIDField()
    table_id = serializers.UUIDField(allow_null=True)
    with_household = serializers.BooleanField(required=False, default=False)


def plan_list_row(plan: SeatingPlan) -> dict:
    return {
        "id": str(plan.id),
        "name": plan.name,
        "status": plan.status,
        "seated": getattr(plan, "seated", 0),
        "created_at": plan.created_at,
    }
