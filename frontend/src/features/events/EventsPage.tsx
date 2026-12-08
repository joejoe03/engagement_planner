import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { createEvent, listEvents } from '@/api/events'
import { errorMessage } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import { Alert, Badge, Button, Card, EmptyState, PageHeader, Pagination, Spinner } from '@/components/ui'
import { formatEventDateTime } from '@/lib/datetime'
import { ROLE_LABELS } from '@/lib/labels'
import { paths } from '@/lib/paths'
import { usePageTitle } from '@/lib/usePageTitle'
import { EventForm } from './EventForm'

export function EventsPage() {
  usePageTitle('Your events')
  const [page, setPage] = useState(1)
  const [creating, setCreating] = useState(false)
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const events = useQuery({
    queryKey: queryKeys.eventList(page),
    queryFn: () => listEvents(page),
    placeholderData: keepPreviousData,
  })

  const create = useMutation({
    mutationFn: createEvent,
    onSuccess: async (event) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.events }),
        queryClient.invalidateQueries({ queryKey: queryKeys.me }),
      ])
      navigate(paths.event(event.id))
    },
  })

  return (
    <main className="container stack">
      <PageHeader
        title="Your events"
        subtitle="Choose an event to manage, or create a new one."
        actions={
          !creating && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              New event
            </Button>
          )
        }
      />

      {creating && (
        <Card title="New event">
          <EventForm
            submitLabel="Create event"
            pending={create.isPending}
            error={create.error}
            onSubmit={(input) => create.mutate(input)}
            onCancel={() => {
              create.reset()
              setCreating(false)
            }}
          />
        </Card>
      )}

      {events.isPending && <Spinner />}
      {events.isError && <Alert>{errorMessage(events.error)}</Alert>}

      {events.data && events.data.results.length === 0 && (
        <EmptyState>You are not part of any event yet. Create your first one to get started.</EmptyState>
      )}

      {events.data && events.data.results.length > 0 && (
        <>
          <div className="grid">
            {events.data.results.map((event) => (
              <Link key={event.id} to={paths.event(event.id)} className="card card--link">
                <h2>{event.name}</h2>
                <p>{formatEventDateTime(event.starts_at, event.timezone)}</p>
                {event.venue && <p>{event.venue}</p>}
                {event.role && (
                  <p>
                    <Badge variant="primary">{ROLE_LABELS[event.role]}</Badge>
                  </p>
                )}
              </Link>
            ))}
          </div>
          <Pagination page={page} count={events.data.count} onChange={setPage} />
        </>
      )}
    </main>
  )
}
