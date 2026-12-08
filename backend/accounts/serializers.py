from rest_framework import serializers

from events.models import EventMember

from .models import User


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField()
    password = serializers.CharField(write_only=True)


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "full_name", "email"]


class MembershipSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField(source="event.id")
    name = serializers.CharField(source="event.name")

    class Meta:
        model = EventMember
        fields = ["id", "name", "role"]
