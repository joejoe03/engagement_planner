import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage, isApiError } from "@/api/errors";
import { updateGuest } from "@/api/guests";
import { deleteHousehold, getHousehold } from "@/api/households";
import { queryKeys } from "@/api/queryKeys";
import type { HouseholdMember } from "@/api/types";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  Spinner,
} from "@/components/ui";
import { GuestFormDialog } from "@/features/guests/GuestFormDialog";
import { RSVP_BADGE, RSVP_LABELS } from "@/lib/labels";
import { EditHouseholdDialog } from "./HouseholdDialogs";

interface Props {
  eventId: string;
  householdId: string;
  canEdit: boolean;
  onDeleted: () => void;
}

export function HouseholdDetailPane({
  eventId,
  householdId,
  canEdit,
  onDeleted,
}: Props) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const [leaving, setLeaving] = useState<HouseholdMember | null>(null);

  const household = useQuery({
    queryKey: queryKeys.household(eventId, householdId),
    queryFn: () => getHousehold(eventId, householdId),
    retry: false,
  });

  const remove = useMutation({
    mutationFn: () => deleteHousehold(eventId, householdId),
    onSuccess: async () => {
      setConfirmingDelete(false);
      onDeleted(); // leave the page first, so the deleted household is not re-fetched
      await queryClient.invalidateQueries({
        queryKey: queryKeys.households(eventId),
        refetchType: "none",
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.guests(eventId),
      });
    },
    onError: () => setConfirmingDelete(false),
  });

  // "Remove" only takes the guest out of this household. The guest stays on the guest list.
  const removeMember = useMutation({
    mutationFn: (guestId: string) =>
      updateGuest(eventId, guestId, { household_id: null }),
    onSuccess: async () => {
      setLeaving(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.guests(eventId) }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.households(eventId),
        }),
      ]);
    },
    onError: () => setLeaving(null),
  });

  if (household.isPending) return <Spinner />;
  if (household.isError) {
    const missing =
      isApiError(household.error) && household.error.status === 404;
    return (
      <Alert>
        {missing
          ? "This household does not exist."
          : errorMessage(household.error)}
      </Alert>
    );
  }

  const data = household.data;
  const representative = data.members.find(
    (member) => member.id === data.representative_id,
  );

  return (
    <section className="card pane-detail-card" aria-label="Household detail">
      <div className="pane-detail-card__header">
        <div>
          <h2>{data.name}</h2>
          <div className="person__sub">
            {data.member_count} member{data.member_count === 1 ? "" : "s"}
          </div>
        </div>
        {canEdit && (
          <div className="inline-controls">
            <Button onClick={() => setEditing(true)}>Edit household</Button>
            <Button onClick={() => setAdding(true)}>Add member</Button>
          </div>
        )}
      </div>

      <div className="pane-detail-card__section">
        <h3 className="section-title">Members</h3>
        {remove.isError && <Alert>{errorMessage(remove.error)}</Alert>}
        {removeMember.isError && (
          <Alert>{errorMessage(removeMember.error)}</Alert>
        )}
        {data.members.length === 0 && (
          <p className="note">
            No members yet. Add the first guest to this household.
          </p>
        )}
        {data.members.map((member) => (
          <div key={member.id} className="member-card">
            <Avatar
              name={member.name}
              tone={member.is_child ? "sand" : "green"}
            />
            <div className="member-card__main">
              <div className="person__name">{member.name}</div>
              <div className="person__sub">
                {member.is_child ? `Child, age ${member.age}` : "Adult"}
                {member.id === data.representative_id && " · Representative"}
              </div>
            </div>
            <Badge variant={RSVP_BADGE[member.rsvp_status]}>
              {RSVP_LABELS[member.rsvp_status]}
            </Badge>
            {canEdit && (
              <Button
                variant="danger"
                aria-label={`Remove ${member.name} from household`}
                onClick={() => setLeaving(member)}
              >
                Remove
              </Button>
            )}
          </div>
        ))}
      </div>

      <div className="pane-detail-card__section">
        <h3 className="section-title">Rules for this household</h3>
        <div className="note">
          {representative
            ? `${representative.name} is the representative. They receive the invitation link and answer for the children.`
            : "No representative yet. The first adult added becomes the representative, or choose one with Edit household."}
        </div>
      </div>

      {canEdit && (
        <div className="pane-detail-card__section">
          <Button variant="danger" onClick={() => setConfirmingDelete(true)}>
            Delete household
          </Button>
        </div>
      )}

      <EditHouseholdDialog
        eventId={eventId}
        household={data}
        open={editing}
        onClose={() => setEditing(false)}
      />
      <GuestFormDialog
        eventId={eventId}
        open={adding}
        defaultHouseholdId={data.id}
        onClose={() => setAdding(false)}
      />
      <ConfirmDialog
        open={confirmingDelete}
        title="Delete this household?"
        confirmLabel="Delete household"
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirmingDelete(false)}
      >
        <p>
          “{data.name}” will be deleted. Its guests stay on the guest list, with
          no household.
        </p>
      </ConfirmDialog>
      <ConfirmDialog
        open={leaving !== null}
        title="Remove from household?"
        confirmLabel="Remove"
        pending={removeMember.isPending}
        onConfirm={() => leaving && removeMember.mutate(leaving.id)}
        onClose={() => setLeaving(null)}
      >
        <p>
          {leaving?.name} will be taken out of “{data.name}”. They stay on the
          guest list, with no household.
          {leaving?.id === data.representative_id &&
            " Another adult in the household becomes the representative."}
        </p>
      </ConfirmDialog>
    </section>
  );
}
