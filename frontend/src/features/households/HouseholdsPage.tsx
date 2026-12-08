import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { errorMessage } from '@/api/errors'
import { Alert, Button, EmptyState, PageHeader, Spinner } from '@/components/ui'
import { useEvent } from '@/features/events/useEvent'
import { useHouseholds } from '@/features/guests/useLookups'
import { formatEventDay } from '@/lib/datetime'
import { paths } from '@/lib/paths'
import { usePageTitle } from '@/lib/usePageTitle'
import { HouseholdDetailPane } from './HouseholdDetailPane'
import { NewHouseholdDialog } from './HouseholdDialogs'

/** List of households on the left, the selected one on the right (/households/:householdId). */
export function HouseholdsPage() {
  usePageTitle('Households')
  const event = useEvent()
  const { householdId } = useParams()
  const navigate = useNavigate()
  const households = useHouseholds(event.id)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const canEdit = event.role === 'OWNER' || event.role === 'EDITOR'

  const visible = (households.data ?? []).filter((h) => h.name.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <>
      <PageHeader
        eyebrow={`${event.name} · ${formatEventDay(event.starts_at, event.timezone)}`}
        title="Households"
        actions={
          canEdit && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              New household
            </Button>
          )
        }
      />

      <div className="panes">
        <section className="card pane-list" aria-label="Household list">
          <input
            className="field__control"
            type="search"
            aria-label="Search households"
            placeholder="Search households"
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
          />
          {households.isPending && <Spinner />}
          {households.isError && <Alert>{errorMessage(households.error)}</Alert>}
          {households.data?.length === 0 && (
            <EmptyState>{canEdit ? 'No households yet. Create the first one.' : 'No households yet.'}</EmptyState>
          )}
          {households.data && households.data.length > 0 && visible.length === 0 && (
            <EmptyState>No household matches your search.</EmptyState>
          )}
          {visible.map((household) => (
            <Link
              key={household.id}
              to={paths.eventHouseholds(event.id, household.id)}
              className={`list-item ${household.id === householdId ? 'list-item--active' : ''}`.trim()}
              aria-current={household.id === householdId ? 'page' : undefined}
            >
              <div>
                <div className="list-item__name">{household.name}</div>
                <div className="list-item__sub">
                  {household.member_count} member{household.member_count === 1 ? '' : 's'}
                </div>
              </div>
            </Link>
          ))}
        </section>

        <div className="pane-detail">
          {householdId ? (
            <HouseholdDetailPane
              key={householdId}
              eventId={event.id}
              householdId={householdId}
              canEdit={canEdit}
              onDeleted={() => navigate(paths.eventHouseholds(event.id), { replace: true })}
            />
          ) : (
            <EmptyState>Select a household to see its members.</EmptyState>
          )}
        </div>
      </div>

      <NewHouseholdDialog
        eventId={event.id}
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(household) => {
          setCreating(false)
          navigate(paths.eventHouseholds(event.id, household.id))
        }}
      />
    </>
  )
}
