from django.db.models import Count
from rest_framework import serializers

from .models import SeatAssignment, SeatingPlan, SeatingTable


class TableSerializer(serializers.ModelSerializer):
    capacity = serializers.IntegerField(min_value=1, max_value=100)

    class Meta:
        model = SeatingTable
        fields = ["id", "name", "label", "capacity"]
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

    def create(self, validated_data):
        return SeatingTable.objects.create(event=self.context["event"], **validated_data)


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
