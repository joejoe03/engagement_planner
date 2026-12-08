from .services import record


class AuditedViewSetMixin:
    """Logs create / update / delete for an event-scoped ModelViewSet.

    Set `audit_type` ("guest", "household", ...) and `audit_fields`, a map from the model attribute to the
    words used in the log. Update entries list WHICH fields changed, never their values (phone numbers
    stay out of the log). Override `audit_label(obj)` to change what the entry is "about".
    """

    audit_type = ""
    audit_noun = ""  # "Guest": entries read "Guest added" / "Guest removed"
    audit_action_prefix = ""  # defaults to audit_type; e.g. "seating.table" gives "seating.table.added"
    audit_fields: dict[str, str] = {}

    def audit_label(self, obj) -> str:
        return getattr(obj, "name", str(obj))

    def _prefix(self):
        return self.audit_action_prefix or self.audit_type

    def _noun(self):
        return self.audit_noun or self.audit_type.title()

    def _audit(self, action, obj, detail=""):
        record(
            self.event,
            f"{self._prefix()}.{action}",
            actor=self.request.user,
            target_label=self.audit_label(obj),
            target=f"{type(obj).__name__}:{obj.pk}",
            detail=detail,
        )

    def perform_create(self, serializer):
        obj = serializer.save()
        self._audit("created", obj, f"{self._noun()} added")

    def perform_update(self, serializer):
        before = {field: getattr(serializer.instance, field) for field in self.audit_fields}
        obj = serializer.save()
        changed = [label for field, label in self.audit_fields.items() if getattr(obj, field) != before[field]]
        if changed:
            self._audit("updated", obj, f"Changed: {', '.join(changed)}")

    def perform_destroy(self, instance):
        label, pk = self.audit_label(instance), instance.pk
        instance.delete()
        record(
            self.event,
            f"{self._prefix()}.deleted",
            actor=self.request.user,
            target_label=label,
            target=f"{type(instance).__name__}:{pk}",
            detail=f"{self._noun()} removed",
        )
