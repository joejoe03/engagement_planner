import { lazy, Suspense, useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { errorMessage, isApiError } from '@/api/errors'
import { deleteTable } from '@/api/seating'
import type { BoardTable } from '@/api/types'
import { Alert, Badge, Button, ConfirmDialog, EmptyState, PageHeader, Spinner } from '@/components/ui'
import { useEvent } from '@/features/events/useEvent'
import { formatEventDay } from '@/lib/datetime'
import { PLAN_STATUS_BADGE, PLAN_STATUS_LABELS } from '@/lib/labels'
import { paths } from '@/lib/paths'
import { usePageTitle } from '@/lib/usePageTitle'
import type { Selected } from '../seating/TableCard'
import { TableDialog } from '../seating/TableDialog'
import { UnseatedPanel } from '../seating/UnseatedPanel'
import { useSeatingPlan } from '../seating/useSeatingPlan'
import { snapToGround } from './scene/venuePlan'
import { obstacleUnder, overlaps } from './tableGeometry'
import { TablePanel } from './TablePanel'
import { useTableLayout, withDrafts } from './useTableLayout'

// The 3D library is large: load it only when this page opens.
const VenueCanvas = lazy(() => import('./VenueCanvas'))

type Dialogs = { kind: 'none' } | { kind: 'table'; table?: BoardTable } | { kind: 'delete-table'; table: BoardTable }

const NO_TABLES: BoardTable[] = []

/** The seating plan inside the venue. Same plans, tables and seats as SeatingPage. */
export function Seating3DPage() {
  usePageTitle('3D seating')
  const event = useEvent()
  const canEdit = event.role === 'OWNER' || event.role === 'EDITOR'

  const [dialog, setDialog] = useState<Dialogs>({ kind: 'none' })
  const [selected, setSelected] = useState<Selected | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [withHousehold, setWithHousehold] = useState(true)
  const [tableId, setTableId] = useState<string | null>(null)
  const [arranging, setArranging] = useState(false)
  const [focus, setFocus] = useState<{ tableId: string } | null>(null)
  const [refused, setRefused] = useState<string | null>(null)

  const { plans, planList, planId, board, choosePlan, refreshAll, seat } = useSeatingPlan(
    event.id,
    withHousehold,
    () => {
      setSelected(null)
      setDraggingId(null)
    },
  )
  const layout = useTableLayout(event.id)
  const removeTable = useMutation({
    mutationFn: (id: string) => deleteTable(event.id, id),
    onSuccess: refreshAll,
    onSettled: () => setDialog({ kind: 'none' }),
  })

  const data = board.data
  const status = data?.plan.status
  const editable = canEdit && status === 'DRAFT'
  const { drafts } = layout
  const savedTables = data?.tables ?? NO_TABLES
  const tables = useMemo(() => withDrafts(savedTables, drafts), [savedTables, drafts])
  const table = tables.find((t) => t.id === tableId)
  const error = seat.error ?? removeTable.error ?? layout.error
  // "3 guests are already seated here in one of the plans" says more than the general message.
  const errorText = (isApiError(error) && error.fieldError('capacity')) || errorMessage(error)

  const seatAt = (guestId: string, target: string | null) => {
    removeTable.reset()
    layout.clearError()
    seat.mutate({ guestId, tableId: target })
  }
  const toggleGuest = (guest: Selected) => setSelected((cur) => (cur?.id === guest.id ? null : guest))
  const chooseTable = (id: string | null) => {
    setRefused(null)
    setTableId(id)
  }
  const moveTable = (id: string, to: { x: number; z: number }) => {
    chooseTable(id)
    layout.change(id, to)
  }

  const clickTable = (id: string) => {
    chooseTable(id)
    const alreadyThere = tables.find((t) => t.id === id)?.guests.some((g) => g.id === selected?.id)
    if (editable && !arranging && selected && !alreadyThere) seatAt(selected.id, id)
  }
  const clickGuest = (guestId: string, at: string) => {
    const guest = tables.find((t) => t.id === at)?.guests.find((g) => g.id === guestId)
    const selectedElsewhere = selected && !tables.find((t) => t.id === at)?.guests.some((g) => g.id === selected.id)
    // With someone chosen to be seated, their table is what counts, not who was hit by the click.
    if (!guest || !editable || arranging || selectedElsewhere) return clickTable(at)
    chooseTable(at)
    toggleGuest({ id: guest.id, name: guest.name })
  }

  const warning = refused ?? (table ? standingWarning(table, tables) : null)

  return (
    <>
      <PageHeader
        eyebrow={`${event.name} · ${formatEventDay(event.starts_at, event.timezone)}`}
        title="3D seating"
        actions={
          <>
            {status && <Badge variant={PLAN_STATUS_BADGE[status]}>{PLAN_STATUS_LABELS[status]}</Badge>}
            <Link
              className="btn btn--secondary"
              to={`${paths.eventSeating(event.id)}${planId ? `?plan=${encodeURIComponent(planId)}` : ''}`}
            >
              Open as a list
            </Link>
          </>
        }
      />

      {plans.isPending && <Spinner />}
      {plans.isError && <Alert>{errorMessage(plans.error)}</Alert>}
      {board.isError && <Alert>{errorMessage(board.error)}</Alert>}
      {error != null && <Alert>{errorText}</Alert>}

      {plans.data && planList.length === 0 && (
        <EmptyState>
          No seating plan yet. {canEdit && <Link to={paths.eventSeating(event.id)}>Create the first plan</Link>}
        </EmptyState>
      )}

      {planList.length > 0 && (
        <div className="plan-bar">
          <label className="visually-hidden" htmlFor="plan-select-3d">
            Seating plan
          </label>
          <select
            id="plan-select-3d"
            className="field__control"
            value={planId}
            onChange={(e) => {
              setSelected(null)
              choosePlan(e.target.value)
            }}
          >
            {planList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {PLAN_STATUS_LABELS[p.status]} · {p.seated} seated
              </option>
            ))}
          </select>
          {canEdit && (
            <>
              <div className="mode-switch" role="group" aria-label="What dragging does">
                <Button
                  variant={arranging ? 'secondary' : 'primary'}
                  aria-pressed={!arranging}
                  onClick={() => setArranging(false)}
                >
                  Seat guests
                </Button>
                <Button
                  variant={arranging ? 'primary' : 'secondary'}
                  aria-pressed={arranging}
                  onClick={() => {
                    setSelected(null)
                    setArranging(true)
                  }}
                >
                  Arrange tables
                </Button>
              </div>
              <Button onClick={() => setDialog({ kind: 'table' })}>Add table</Button>
            </>
          )}
        </div>
      )}

      {board.isPending && planId !== '' && <Spinner />}

      {data && (
        <>
          {canEdit && status !== 'DRAFT' && (
            <Alert variant="info">
              This plan is {status === 'APPROVED' ? 'approved' : 'waiting for approval'}, so seats are locked. Reopen it
              on the Seating plan page to make changes.
            </Alert>
          )}
          <div className="seating3d">
            <UnseatedPanel
              guests={data.unseated}
              confirmed={data.stats.confirmed}
              editable={editable}
              hint="Drag a guest onto a table in the picture, or select a guest and click the table."
              selected={selected}
              draggingSeated={false}
              withHousehold={withHousehold}
              onWithHousehold={setWithHousehold}
              onSelect={(guest) => {
                setArranging(false)
                toggleGuest(guest)
              }}
              onDragGuest={setDraggingId}
              onDropToUnseat={() => undefined}
            />
            <Suspense fallback={<Spinner />}>
              <VenueCanvas
                tables={tables}
                selectedTableId={table?.id ?? null}
                selectedGuestId={selected?.id ?? null}
                arranging={arranging}
                focus={focus}
                onTable={clickTable}
                onGuest={clickGuest}
                onNothing={() => {
                  chooseTable(null)
                  setSelected(null)
                }}
                onMove={moveTable}
                onMoveRefused={(id, obstacle) => {
                  chooseTable(id)
                  setRefused(`A table can't stand ${obstacle}, so it was put back.`)
                }}
                onDropGuest={(id) => {
                  if (!draggingId) return
                  chooseTable(id)
                  seatAt(draggingId, id)
                }}
                onNudge={(dx, dz) => {
                  if (!table) return
                  const to = snapToGround({ x: table.x + dx, z: table.z + dz })
                  const obstacle = obstacleUnder({ ...table, ...to })
                  if (obstacle) setRefused(`A table can't stand ${obstacle}.`)
                  else moveTable(table.id, to)
                }}
              >
                <p className="venue__hint" role="status">
                  {arranging ? (
                    'Drag a table to move it. Drag the ground to look around.'
                  ) : selected && editable ? (
                    <>
                      Click a table to seat {selected.name}.{' '}
                      <button type="button" className="link-button" onClick={() => setSelected(null)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    'Drag to look around, scroll or pinch to zoom.'
                  )}
                </p>
              </VenueCanvas>
            </Suspense>
            <TablePanel
              tables={tables}
              table={table}
              editable={editable}
              canManageTables={canEdit}
              selected={selected}
              warning={warning}
              onChooseTable={(id) => {
                chooseTable(id || null)
                if (id) setFocus({ tableId: id })
              }}
              onSelect={toggleGuest}
              onSeatHere={() => selected && table && seatAt(selected.id, table.id)}
              onUnseat={(guestId) => seatAt(guestId, null)}
              onLayout={(patch) => {
                if (!table) return
                setRefused(null)
                layout.change(table.id, patch)
              }}
              onEdit={() => table && setDialog({ kind: 'table', table })}
              onDelete={() => table && setDialog({ kind: 'delete-table', table })}
            />
          </div>
          <p className="muted">
            {data.stats.seated} of {data.stats.confirmed} confirmed guests are seated. Where tables stand is the same in
            every plan of this event. Sizes and distances are approximate: check with the venue that everything fits.
          </p>
        </>
      )}

      <TableDialog
        eventId={event.id}
        open={dialog.kind === 'table'}
        table={dialog.kind === 'table' ? dialog.table : undefined}
        onClose={() => setDialog({ kind: 'none' })}
      />
      <ConfirmDialog
        open={dialog.kind === 'delete-table'}
        title="Delete this table?"
        confirmLabel="Delete table"
        pending={removeTable.isPending}
        onConfirm={() => dialog.kind === 'delete-table' && removeTable.mutate(dialog.table.id)}
        onClose={() => setDialog({ kind: 'none' })}
      >
        <p>
          {dialog.kind === 'delete-table' ? dialog.table.name : ''} is removed from every plan, and its guests become
          unseated.
        </p>
      </ConfirmDialog>
    </>
  )
}

function standingWarning(table: BoardTable, tables: BoardTable[]): string | null {
  const obstacle = obstacleUnder(table)
  if (obstacle) return `Part of this table is ${obstacle}.`
  const touching = tables.filter((other) => other.id !== table.id && overlaps(table, other))
  return touching.length > 0 ? `Too close to ${touching.map((t) => t.name).join(' and ')}.` : null
}
