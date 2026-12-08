import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { deleteEvent, updateEvent } from '@/api/events'
import { errorMessage } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import type { EventInput } from '@/api/types'
import { Alert, Button, Card, ConfirmDialog, PageHeader } from '@/components/ui'
import { formatEventDateTime } from '@/lib/datetime'
import { ROLE_LABELS } from '@/lib/labels'
import { paths } from '@/lib/paths'
import { usePageTitle } from '@/lib/usePageTitle'
import { EventForm } from './EventForm'
import { useEvent } from './useEvent'

export function EventOverviewPage() {
  const event = useEvent()
  usePageTitle(event.name)
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const isOwner = event.role === 'OWNER'

  const update = useMutation({
    mutationFn: (input: EventInput) => updateEvent(event.id, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.events })
      await queryClient.invalidateQueries({ queryKey: queryKeys.me })
      setEditing(false)
    },
  })

  const remove = useMutation({
    mutationFn: () => deleteEvent(event.id),
    onSuccess: async () => {
      // Leave the page first so the deleted event is not re-fetched (it would be a 404).
      navigate(paths.home, { replace: true })
      await queryClient.invalidateQueries({ queryKey: queryKeys.events, refetchType: 'none' })
      await queryClient.invalidateQueries({ queryKey: queryKeys.me })
    },
    onSettled: () => setConfirmingDelete(false),
  })

  return (
    <>
      <PageHeader
        title={event.name}
        actions={
          isOwner &&
          !editing && (
            <Button onClick={() => setEditing(true)}>Edit details</Button>
          )
        }
      />

      {editing ? (
        <Card title="Edit event">
          <EventForm
            initial={event}
            submitLabel="Save changes"
            pending={update.isPending}
            error={update.error}
            onSubmit={(input) => update.mutate(input)}
            onCancel={() => {
              update.reset()
              setEditing(false)
            }}
          />
        </Card>
      ) : (
        <Card title="Details">
          <dl className="definition-list">
            <dt>Starts</dt>
            <dd>{formatEventDateTime(event.starts_at, event.timezone)}</dd>
            <dt>Timezone</dt>
            <dd>{event.timezone}</dd>
            <dt>Venue</dt>
            <dd>{event.venue || 'Not set'}</dd>
            {event.role && (
              <>
                <dt>Your role</dt>
                <dd>{ROLE_LABELS[event.role]}</dd>
              </>
            )}
          </dl>
        </Card>
      )}

      {isOwner && (
        <Card title="Danger zone">
          <div className="stack">
            <p>Deleting an event permanently removes its guests, invitations, seating plans and messages.</p>
            {remove.isError && <Alert>{errorMessage(remove.error)}</Alert>}
            <div>
              <Button variant="danger" onClick={() => setConfirmingDelete(true)}>
                Delete event
              </Button>
            </div>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={confirmingDelete}
        title="Delete this event?"
        confirmLabel="Delete event"
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirmingDelete(false)}
      >
        <p>
          “{event.name}” and everything in it will be deleted. This cannot be undone.
        </p>
      </ConfirmDialog>
    </>
  )
}
