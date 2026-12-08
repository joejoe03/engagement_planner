from rest_framework import serializers

from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    type = serializers.CharField(read_only=True)
    actor_name = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = ["id", "created_at", "type", "action", "actor_kind", "actor_name", "detail", "target_label"]
        read_only_fields = fields

    def get_actor_name(self, obj):
        if obj.actor_kind != AuditLog.ActorKind.USER:
            return ""
        user = obj.actor_user
        return (user.full_name or user.username) if user else "Deleted user"
