from rest_framework import serializers
from rest_framework.exceptions import NotFound

from accounts.models import User
from accounts.serializers import UserSerializer

from .models import Event, EventMember


class EventSerializer(serializers.ModelSerializer):
    created_by_id = serializers.UUIDField(read_only=True)
    # Added by the view's queryset (my role in this event). Absent right after create.
    role = serializers.CharField(read_only=True)

    class Meta:
        model = Event
        fields = ["id", "name", "starts_at", "venue", "timezone", "created_by_id", "role"]


def _clear_default_sender(event, keep_pk=None):
    """Only one default sender per event: unset the current one before setting a new one."""
    EventMember.objects.filter(event=event, is_default_sender=True).exclude(pk=keep_pk).update(
        is_default_sender=False
    )


class MemberSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)
    # Only used when adding a member: which existing user to add.
    username = serializers.CharField(write_only=True)

    class Meta:
        model = EventMember
        fields = ["id", "user", "username", "role", "sends_for", "is_default_sender"]

    def create(self, validated_data):
        event = self.context["event"]
        username = validated_data.pop("username")
        try:
            user = User.objects.get(username=username, is_active=True)
        except User.DoesNotExist:
            raise NotFound("No user with that username.")
        if EventMember.objects.filter(event=event, user=user).exists():
            raise serializers.ValidationError({"username": ["This user is already a member."]})

        if validated_data.get("is_default_sender"):
            _clear_default_sender(event)
        return EventMember.objects.create(event=event, user=user, **validated_data)

    def update(self, instance, validated_data):
        if "username" in validated_data:
            raise serializers.ValidationError({"username": ["The user of a membership cannot be changed."]})
        if validated_data.get("is_default_sender"):
            _clear_default_sender(instance.event, keep_pk=instance.pk)
        return super().update(instance, validated_data)
