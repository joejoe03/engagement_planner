import { useState } from 'react'
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '@/api/errors'
import { deleteGuest, exportGuestsUrl, listGuests, type GuestFilters } from '@/api/guests'
import { queryKeys } from '@/api/queryKeys'
import type { Affiliation, Guest, RsvpStatus } from '@/api/types'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Pagination,
  Spinner,
  StatTile,
} from '@/components/ui'
import { useEvent } from '@/features/events/useEvent'
import { formatEventDay } from '@/lib/datetime'
import { AFFILIATIONS, AFFILIATION_LABELS, RSVP_BADGE, RSVP_LABELS, RSVP_STATUSES } from '@/lib/labels'
import { maskPhone } from '@/lib/phone'
import { usePageTitle } from '@/lib/usePageTitle'
import { useDebouncedValue } from '@/lib/useDebouncedValue'
import { CategoriesDialog } from './CategoriesDialog'
import { GuestFormDialog } from './GuestFormDialog'
import { ImportDialog } from './ImportDialog'
import { useCategories, useHouseholds } from './useLookups'

type Dialogs = { kind: 'none' } | { kind: 'form'; guest?: Guest } | { kind: 'import' } | { kind: 'categories' }

export function GuestsPage() {
  usePageTitle('Guests')
  const event = useEvent()
  const queryClient = useQueryClient()
  const canEdit = event.role === 'OWNER' || event.role === 'EDITOR'

  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [affiliation, setAffiliation] = useState<Affiliation | ''>('')
  const [rsvp, setRsvp] = useState<RsvpStatus | ''>('')
  const [page, setPage] = useState(1)
  const [dialog, setDialog] = useState<Dialogs>({ kind: 'none' })
  const [toDelete, setToDelete] = useState<Guest | null>(null)

  const debouncedSearch = useDebouncedValue(search.trim())
  const filters: GuestFilters = { search: debouncedSearch, category, affiliation, rsvp_status: rsvp }
  const filtered = Boolean(debouncedSearch || category || affiliation || rsvp)

  const guests = useQuery({
    queryKey: queryKeys.guestList(event.id, filters, page),
    queryFn: () => listGuests(event.id, filters, page),
    placeholderData: keepPreviousData,
  })
  const categories = useCategories(event.id)
  const households = useHouseholds(event.id)
  const categoryName = new Map(categories.data?.map((c) => [c.id, c.name]))
  const householdName = new Map(households.data?.map((h) => [h.id, h.name]))

  // One tiny request per status: only the "count" in the answer is used.
  const countOf = (status: RsvpStatus | '') => ({
    queryKey: queryKeys.guestCount(event.id, status),
    queryFn: () => listGuests(event.id, { rsvp_status: status }, 1, 1),
    select: (data: { count: number }) => data.count,
  })
  const [invited, pending, attending, declined, cancelled] = useQueries({
    queries: ['', 'PENDING', 'ATTENDING', 'NOT_ATTENDING', 'CANCELLED'].map((s) => countOf(s as RsvpStatus | '')),
  })
  const stat = (query?: { data?: number }) => query?.data ?? '–'

  const remove = useMutation({
    mutationFn: (guest: Guest) => deleteGuest(event.id, guest.id),
    onSuccess: async () => {
      setToDelete(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.guests(event.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.households(event.id) }),
      ])
    },
    onError: () => setToDelete(null),
  })

  // Any filter change goes back to the first page.
  const filterChange = (apply: () => void) => {
    apply()
    setPage(1)
  }

  const closeDialog = () => setDialog({ kind: 'none' })

  return (
    <>
      <PageHeader
        eyebrow={`${event.name} · ${formatEventDay(event.starts_at, event.timezone)}`}
        title="Guests"
        actions={
          <>
            <Button onClick={() => setDialog({ kind: 'categories' })}>Categories</Button>
            {canEdit && <Button onClick={() => setDialog({ kind: 'import' })}>Import CSV</Button>}
            <a className="btn btn--secondary" href={exportGuestsUrl(event.id)}>
              Export
            </a>
            {canEdit && (
              <Button variant="primary" onClick={() => setDialog({ kind: 'form' })}>
                Add guest
              </Button>
            )}
          </>
        }
      />

      <div className="stats">
        <StatTile label="Invited" value={stat(invited)} />
        <StatTile label="Attending" value={stat(attending)} tone="success" />
        <StatTile label="Pending" value={stat(pending)} tone="warning" />
        <StatTile label="Declined" value={stat(declined)} tone="danger" />
        <StatTile label="Cancelled" value={stat(cancelled)} tone="muted" />
      </div>

      <div className="filters">
        <input
          className="field__control filters__search"
          type="search"
          aria-label="Search guests"
          placeholder="Search by name or phone"
          value={search}
          maxLength={100}
          onChange={(e) => filterChange(() => setSearch(e.target.value))}
        />
        <FilterSelect
          label="Category"
          value={category}
          onChange={(v) => filterChange(() => setCategory(v))}
          allLabel="All categories"
        >
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          label="Side"
          value={affiliation}
          onChange={(v) => filterChange(() => setAffiliation(v as Affiliation | ''))}
          allLabel="All sides"
        >
          {AFFILIATIONS.map((a) => (
            <option key={a} value={a}>
              {AFFILIATION_LABELS[a]}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          label="RSVP status"
          value={rsvp}
          onChange={(v) => filterChange(() => setRsvp(v as RsvpStatus | ''))}
          allLabel="Any RSVP"
        >
          {RSVP_STATUSES.map((s) => (
            <option key={s} value={s}>
              {RSVP_LABELS[s]}
            </option>
          ))}
        </FilterSelect>
      </div>

      {remove.isError && <Alert>{errorMessage(remove.error)}</Alert>}
      {guests.isPending && <Spinner />}
      {guests.isError && <Alert>{errorMessage(guests.error)}</Alert>}

      {guests.data && guests.data.count === 0 && (
        <EmptyState>
          {filtered
            ? 'No guests match these filters.'
            : canEdit
              ? 'No guests yet. Add your first guest, or import a CSV file.'
              : 'No guests yet.'}
        </EmptyState>
      )}

      {guests.data && guests.data.count > 0 && (
        <div className="table-wrap">
          <table className="table">
            <caption className="visually-hidden">Guest list</caption>
            <thead>
              <tr>
                <th scope="col">Guest</th>
                <th scope="col">Household</th>
                <th scope="col">Category</th>
                <th scope="col">Side</th>
                <th scope="col">RSVP</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {guests.data.results.map((guest) => (
                <tr key={guest.id}>
                  <td>
                    <div className="person">
                      <Avatar name={guest.name} tone={guest.is_child ? 'sand' : 'green'} />
                      <div>
                        <div className="person__name">{guest.name}</div>
                        <div className="person__sub">
                          {guest.is_child ? `Child, age ${guest.age}` : `WhatsApp ${maskPhone(guest.phone)}`}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>{(guest.household_id && householdName.get(guest.household_id)) || 'None'}</td>
                  <td>{(guest.category_id && categoryName.get(guest.category_id)) || '–'}</td>
                  <td>{AFFILIATION_LABELS[guest.affiliation]}</td>
                  <td>
                    <Badge variant={RSVP_BADGE[guest.rsvp_status]}>{RSVP_LABELS[guest.rsvp_status]}</Badge>
                  </td>
                  <td>
                    {canEdit && (
                      <div className="row-actions">
                        <Button
                          size="small"
                          variant="ghost"
                          aria-label={`Edit ${guest.name}`}
                          onClick={() => setDialog({ kind: 'form', guest })}
                        >
                          Edit
                        </Button>
                        <Button
                          size="small"
                          variant="ghost"
                          aria-label={`Delete ${guest.name}`}
                          onClick={() => {
                            remove.reset()
                            setToDelete(guest)
                          }}
                        >
                          Delete
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="table-footer">
            <span>
              Showing {guests.data.results.length} of {guests.data.count} guests
            </span>
            <span>Children use their parent&apos;s invitation link.</span>
          </div>
        </div>
      )}

      {guests.data && <Pagination page={page} count={guests.data.count} onChange={setPage} />}

      <GuestFormDialog
        eventId={event.id}
        open={dialog.kind === 'form'}
        guest={dialog.kind === 'form' ? dialog.guest : undefined}
        onClose={closeDialog}
      />
      <ImportDialog eventId={event.id} open={dialog.kind === 'import'} onClose={closeDialog} />
      <CategoriesDialog
        eventId={event.id}
        open={dialog.kind === 'categories'}
        canEdit={canEdit}
        onClose={closeDialog}
      />
      <ConfirmDialog
        open={toDelete !== null}
        title="Delete this guest?"
        confirmLabel="Delete guest"
        pending={remove.isPending}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onClose={() => setToDelete(null)}
      >
        <p>{toDelete?.name} will be removed from the guest list, along with their invitation.</p>
      </ConfirmDialog>
    </>
  )
}

function FilterSelect({
  label,
  value,
  onChange,
  allLabel,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  allLabel: string
  children: React.ReactNode
}) {
  return (
    <select className="field__control" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{allLabel}</option>
      {children}
    </select>
  )
}
