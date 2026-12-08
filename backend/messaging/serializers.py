from rest_framework import serializers

from guests.serializers import PhoneField

from .models import WhatsAppMessage, WhatsAppSession


class MessageSerializer(serializers.ModelSerializer):
    invitation_id = serializers.UUIDField(read_only=True)
    guest_id = serializers.UUIDField(source="invitation.guest_id", read_only=True)
    guest_name = serializers.CharField(source="invitation.guest.name", read_only=True)
    # Never the whole number: the log is read by every member of the event.
    phone_last4 = serializers.SerializerMethodField()
    sender_name = serializers.SerializerMethodField()
    resend_of_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = WhatsAppMessage
        fields = [
            "id",
            "invitation_id",
            "guest_id",
            "guest_name",
            "phone_last4",
            "sender_name",
            "status",
            "attempts",
            "last_error",
            "queued_at",
            "sent_at",
            "resend_of_id",
        ]
        read_only_fields = fields

    def get_phone_last4(self, obj):
        return obj.invitation.guest.phone[-4:]

    def get_sender_name(self, obj):
        return obj.sender_user.full_name or obj.sender_user.username


class SessionSerializer(serializers.ModelSerializer):
    """What the browser may see of a WhatsApp session. The key itself is never included."""

    connected = serializers.SerializerMethodField()

    class Meta:
        model = WhatsAppSession
        fields = ["status", "phone_number", "connected", "last_connected_at"]
        read_only_fields = fields

    def get_connected(self, obj):
        return obj.status == WhatsAppSession.Status.CONNECTED and bool(obj.api_key_encrypted)


class ConnectSerializer(serializers.Serializer):
    phone_number = PhoneField(required=True, allow_blank=False)
    api_key = serializers.CharField(min_length=8, max_length=200, trim_whitespace=True, write_only=True)


class SendInvitationSerializer(serializers.Serializer):
    invitation_id = serializers.UUIDField()
