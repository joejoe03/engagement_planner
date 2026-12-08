from django.db.models import Q
from rest_framework import serializers

from .models import CHILD_AGE_LIMIT, Guest, GuestCategory, Household
from .validators import normalize_phone, validate_phone


class PhoneField(serializers.CharField):
    """Accepts '+44 (7700) 900-123' and stores '+447700900123'. Must be international format."""

    def __init__(self, **kwargs):
        kwargs.setdefault("max_length", 32)  # room for typed separators; the stored value is shorter
        kwargs.setdefault("required", False)
        kwargs.setdefault("allow_blank", True)
        kwargs.setdefault("validators", [validate_phone])
        super().__init__(**kwargs)

    def to_internal_value(self, data):
        return normalize_phone(super().to_internal_value(data))


# --------------------------------------------------------------------------- categories


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = GuestCategory
        fields = ["id", "name"]

    def validate_name(self, value):
        # The unique constraint includes the event, which is not a field here, so check by hand.
        others = GuestCategory.objects.filter(event=self.context["event"], name__iexact=value)
        if self.instance:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError("A category with this name already exists.")
        return value

    def create(self, validated_data):
        return GuestCategory.objects.create(event=self.context["event"], **validated_data)


# --------------------------------------------------------------------------- guests


def _clear_representative_if_unfit(guest: Guest) -> None:
    """A representative must be an adult in the household: drop them when that stops being true."""
    unfit = Household.objects.filter(representative=guest)
    if not guest.is_child:
        unfit = unfit.exclude(pk=guest.household_id)
    unfit.update(representative=None)


def _make_first_adult_representative(guest: Guest) -> None:
    """A household with no representative gets its first adult, so someone can answer for it."""
    if guest.household_id and not guest.is_child:
        Household.objects.filter(pk=guest.household_id, representative__isnull=True).update(
            representative=guest
        )


def _promote_adult_if_no_representative(household_id) -> None:
    """After a member leaves, pick another adult if the household lost its representative."""
    household = Household.objects.filter(pk=household_id, representative__isnull=True).first()
    if household is None:
        return
    adult = (
        Guest.objects.filter(household=household)
        .filter(Q(age__isnull=True) | Q(age__gte=CHILD_AGE_LIMIT))
        .order_by("name")
        .first()
    )
    if adult:
        household.representative = adult
        household.save(update_fields=["representative"])


class GuestSerializer(serializers.ModelSerializer):
    household_id = serializers.UUIDField(allow_null=True, required=False)
    category_id = serializers.UUIDField(allow_null=True, required=False)
    phone = PhoneField()
    is_child = serializers.BooleanField(read_only=True)

    class Meta:
        model = Guest
        fields = [
            "id",
            "household_id",
            "category_id",
            "name",
            "phone",
            "age",
            "is_child",
            "affiliation",
            "rsvp_status",
        ]
        # The answer to the invitation changes through the RSVP endpoints only.
        read_only_fields = ["rsvp_status"]

    # The ids come from the client, so check they belong to THIS event.
    def validate_household_id(self, value):
        if value and not Household.objects.filter(pk=value, event=self.context["event"]).exists():
            raise serializers.ValidationError("Household not found in this event.")
        return value

    def validate_category_id(self, value):
        if value and not GuestCategory.objects.filter(pk=value, event=self.context["event"]).exists():
            raise serializers.ValidationError("Category not found in this event.")
        return value

    def validate_phone(self, value):
        if value:
            others = Guest.objects.filter(event=self.context["event"], phone=value)
            if self.instance:
                others = others.exclude(pk=self.instance.pk)
            if others.exists():
                raise serializers.ValidationError("This phone number is already used in this event.")
        return value

    def validate(self, attrs):
        # Adults get the invitation on WhatsApp, so they need a number. Children may not have one.
        if self.instance is None or "phone" in attrs or "age" in attrs:
            phone = attrs.get("phone", self.instance.phone if self.instance else "")
            age = attrs.get("age", self.instance.age if self.instance else None)
            is_child = age is not None and age < CHILD_AGE_LIMIT
            if not phone and not is_child:
                raise serializers.ValidationError(
                    {"phone": ["A phone number is required for guests aged 18 or over."]}
                )
        return attrs

    def create(self, validated_data):
        guest = Guest.objects.create(event=self.context["event"], **validated_data)
        _make_first_adult_representative(guest)
        return guest

    def update(self, instance, validated_data):
        old_household_id = instance.household_id
        guest = super().update(instance, validated_data)
        _clear_representative_if_unfit(guest)
        _make_first_adult_representative(guest)
        if old_household_id and old_household_id != guest.household_id:
            _promote_adult_if_no_representative(old_household_id)
        return guest


# --------------------------------------------------------------------------- households


class HouseholdMemberSerializer(serializers.ModelSerializer):
    is_child = serializers.BooleanField(read_only=True)

    class Meta:
        model = Guest
        fields = ["id", "name", "age", "is_child", "rsvp_status"]


class HouseholdSerializer(serializers.ModelSerializer):
    representative_id = serializers.UUIDField(allow_null=True, required=False)
    member_count = serializers.SerializerMethodField()

    class Meta:
        model = Household
        fields = ["id", "name", "representative_id", "member_count"]

    def get_member_count(self, obj: Household) -> int:
        # The list view annotates this; a freshly created household has no members.
        count = getattr(obj, "member_count", None)
        return count if count is not None else obj.guests.count()

    def validate(self, attrs):
        if "representative_id" not in attrs:
            return attrs
        representative_id = attrs["representative_id"]
        if representative_id is None:
            return attrs
        if self.instance is None:
            raise serializers.ValidationError(
                {"representative_id": ["Add guests to the household first, then choose one."]}
            )
        guest = Guest.objects.filter(pk=representative_id, household=self.instance).first()
        if guest is None or guest.is_child:
            raise serializers.ValidationError({"representative_id": ["Must be an adult in this household."]})
        return attrs

    def create(self, validated_data):
        return Household.objects.create(event=self.context["event"], **validated_data)


class HouseholdDetailSerializer(HouseholdSerializer):
    members = HouseholdMemberSerializer(source="guests", many=True, read_only=True)

    class Meta(HouseholdSerializer.Meta):
        fields = [*HouseholdSerializer.Meta.fields, "members"]
