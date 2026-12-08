from rest_framework import serializers

from .models import Invitation


class InvitationSerializer(serializers.ModelSerializer):
    guest_id = serializers.UUIDField(read_only=True)
    guest_name = serializers.CharField(source="guest.name", read_only=True)
    sender_id = serializers.UUIDField(source="sender_user_id", read_only=True)
    sender_name = serializers.SerializerMethodField()
    # Only the end of the token, so rows can be told apart. The full link is behind /link/.
    token_hint = serializers.SerializerMethodField()

    class Meta:
        model = Invitation
        fields = [
            "id",
            "guest_id",
            "guest_name",
            "sender_id",
            "sender_name",
            "status",
            "token_hint",
            "sent_at",
            "viewed_at",
            "created_at",
        ]
        read_only_fields = fields

    def get_sender_name(self, obj):
        return obj.sender_user.full_name or obj.sender_user.username

    def get_token_hint(self, obj):
        return obj.token[-4:]
