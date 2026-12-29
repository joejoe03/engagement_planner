import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { errorMessage } from '@/api/errors'
import {
  createPlan,
  deletePlan,
  deleteTable,
  planAction,
  planExportUrl,
  renamePlan,
  type PlanAction,
} from '@/api/seating'
import type { BoardTable } from '@/api/types'
import { Alert, Badge, Button, ConfirmDialog, EmptyState, PageHeader, Spinner } from '@/components/ui'
import { useEvent } from '@/features/events/useEvent'
import { formatEventDay } from '@/lib/datetime'
import { PLAN_STATUS_BADGE, PLAN_STATUS_LABELS } from '@/lib/labels'
import { paths } from '@/lib/paths'
import { usePageTitle } from '@/lib/usePageTitle'
import { PlanFormDialog } from './PlanDialogs'
import { TableCard, type Selected } from './TableCard'
import { TableDialog } from './TableDialog'
import { UnseatedPanel } from './UnseatedPanel'
import { useSeatingPlan } from './useSeatingPlan'

type Dialogs =
  | { kind: 'none' }
  | { kind: 'new-plan' }
  | { kind: 'rename-plan' }
  | { kind: 'delete-plan' }
  | { kind: 'table'; table?: BoardTable }
  | { kind: 'delete-table'; table: BoardTable }

const ACTION_LABELS: Record<PlanAction, string> = {
  submit: 'Submit for approval',
  approve: 'Approve plan',
  reopen: 'Reopen plan',
}

export function SeatingPage() {
  usePageTitle('Seating plan')
  const event = useEvent()
  const isOwner = event.role === 'OWNER'
  const canEdit = isOwner || event.role === 'EDITOR'

  const [dialog, setDialog] = useState<Dialogs>({ kind: 'none' })
  const [selected, setSelected] = useState<Selected | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [withHousehold, setWithHousehold] = useState(true)

  const { plans, planList, planId, currentPlan, board, choosePlan: openPlan, refreshAll, afterBoardChange, seat } =
    useSeatingPlan(event.id, withHousehold, () => {
      setSelected(null)
      setDraggingId(null)
    })
  const choosePlan = (id: string) => {
    setSelected(null)
    openPlan(id)
  }
  const workflow = useMutation({
    mutationFn: (action: PlanAction) => planAction(event.id, planId, action),
    onSuccess: afterBoardChange,
  })
  const create = useMutation({
    mutationFn: ({ name, copyFrom }: { name: string; copyFrom?: string }) => createPlan(event.id, name, copyFrom),
    onSuccess: async (data) => {
      await refreshAll()
      choosePlan(data.plan.id)
      setDialog({ kind: 'none' })
    },
  })
  const rename = useMutation({
    mutationFn: (name: string) => renamePlan(event.id, planId, name),
    onSuccess: async (data) => {
      await afterBoardChange(data)
      setDialog({ kind: 'none' })
    },
  })
  const removePlan = useMutation({
    mutationFn: () => deletePlan(event.id, planId),
    onSuccess: async () => {
      setDialog({ kind: 'none' })
      choosePlan('')
      await refreshAll()
    },
    onError: () => setDialog({ kind: 'none' }),
  })
  const removeTable = useMutation({
    mutationFn: (tableId: string) => deleteTable(event.id, tableId),
    onSuccess: refreshAll,
    onSettled: () => setDialog({ kind: 'none' }),
  })

  const data = board.data
  const status = data?.plan.status
  const editable = canEdit && status === 'DRAFT'
  const error = seat.error ?? workflow.error ?? removePlan.error ?? removeTable.error
  const clearErrors = () => {
    seat.reset()
    workflow.reset()
    removePlan.reset()
    removeTable.reset()
  }
  const close = () => {
    create.reset()
    rename.reset()
    setDialog({ kind: 'none' })
  }

  return (
    <>
      <PageHeader
        eyebrow={`${event.name} · ${formatEventDay(event.starts_at, event.timezone)}`}
        title="Seating plan"
        actions={
          <>
            {status && <Badge variant={PLAN_STATUS_BADGE[status]}>{PLAN_STATUS_LABELS[status]}</Badge>}
            {planId && (
              <>
                <Link
                  className="btn btn--secondary no-print"
                  to={`${paths.eventSeating3d(event.id)}?plan=${encodeURIComponent(planId)}`}
                >
                  View in 3D
                </Link>
                <Button className="no-print" onClick={() => window.print()}>
                  Print / PDF
                </Button>
                <a className="btn btn--secondary no-print" href={planExportUrl(event.id, planId)}>
                  Export CSV
                </a>
              </>
            )}
            {canEdit && status && (
              <WorkflowButtons
                status={status}
                isOwner={isOwner}
                pending={workflow.isPending}
                onAction={(action) => {
                  clearErrors()
                  workflow.mutate(action)
                }}
              />
            )}
          </>
        }
      />

      {plans.isPending && <Spinner />}
      {plans.isError && <Alert>{errorMessage(plans.error)}</Alert>}
      {error != null && <Alert>{errorMessage(error)}</Alert>}

      {plans.data && planList.length === 0 && (
        <EmptyState>
          {canEdit ? (
            <div className="stack">
              <span>No seating plan yet. Make one, add your tables, then place the guests who accepted.</span>
              <div>
                <Button variant="primary" onClick={() => setDialog({ kind: 'new-plan' })}>
                  Create the first plan
                </Button>
              </div>
            </div>
          ) : (
            'No seating plan yet.'
          )}
        </EmptyState>
      )}

      {planList.length > 0 && (
        <div className="plan-bar no-print">
          <label className="visually-hidden" htmlFor="plan-select">
            Seating plan
          </label>
          <select
            id="plan-select"
            className="field__control"
            value={planId}
            onChange={(e) => choosePlan(e.target.value)}
          >
            {planList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {PLAN_STATUS_LABELS[p.status]} · {p.seated} seated
              </option>
            ))}
          </select>
          {canEdit && (
            <>
              <Button onClick={() => setDialog({ kind: 'new-plan' })}>New plan</Button>
              <Button onClick={() => setDialog({ kind: 'rename-plan' })} disabled={!planId}>
                Rename
              </Button>
              <Button onClick={() => setDialog({ kind: 'delete-plan' })} disabled={!planId || status === 'APPROVED'}>
                Delete plan
              </Button>
              <Button onClick={() => setDialog({ kind: 'table' })}>Add table</Button>
            </>
          )}
        </div>
      )}

      {board.isPending && planId !== '' && <Spinner />}
      {board.isError && <Alert>{errorMessage(board.error)}</Alert>}

      {data && (
        <>
          {canEdit && status !== 'DRAFT' && (
            <Alert variant="info">
              This plan is {status === 'APPROVED' ? 'approved' : 'waiting for approval'}, so seats are locked. Reopen it
              to make changes.
            </Alert>
          )}
          {editable && selected && (
            <Alert variant="info">
              {selected.name} is selected. Choose a table&apos;s &ldquo;Seat here&rdquo; button, or drag the name onto a
              table.{' '}
              <button type="button" className="link-button" onClick={() => setSelected(null)}>
                Clear selection
              </button>
            </Alert>
          )}

          <div className="panes seating-layout">
            <UnseatedPanel
              guests={data.unseated}
              confirmed={data.stats.confirmed}
              editable={editable}
              selected={selected}
              draggingSeated={draggingId !== null && !data.unseated.some((g) => g.id === draggingId)}
              withHousehold={withHousehold}
              onWithHousehold={setWithHousehold}
              onSelect={(guest) => setSelected((cur) => (cur?.id === guest.id ? null : guest))}
              onDragGuest={setDraggingId}
              onDropToUnseat={() => draggingId && seat.mutate({ guestId: draggingId, tableId: null })}
            />

            <section className="tables-grid" aria-label="Tables">
              {data.tables.length === 0 && (
                <EmptyState>
                  {canEdit ? 'No tables yet. Use “Add table” to add the first one.' : 'No tables yet.'}
                </EmptyState>
              )}
              {data.tables.map((table) => (
                <TableCard
                  key={table.id}
                  table={table}
                  editable={editable}
                  canManageTable={canEdit}
                  selected={selected}
                  dragging={draggingId !== null}
                  onSelect={(guest) => setSelected((cur) => (cur?.id === guest.id ? null : guest))}
                  onSeatHere={() => selected && seat.mutate({ guestId: selected.id, tableId: table.id })}
                  onUnseat={(guestId) => seat.mutate({ guestId, tableId: null })}
                  onDragGuest={setDraggingId}
                  onDropGuest={() => draggingId && seat.mutate({ guestId: draggingId, tableId: table.id })}
                  onEdit={() => setDialog({ kind: 'table', table })}
                  onDelete={() => {
                    clearErrors()
                    setDialog({ kind: 'delete-table', table })
                  }}
                />
              ))}
            </section>
          </div>
          <p className="muted no-print">
            {data.stats.seated} of {data.stats.confirmed} confirmed guests are seated. Only guests who accepted can be
            seated; a guest who cancels loses their seat.
          </p>
        </>
      )}

      <PlanFormDialog
        open={dialog.kind === 'new-plan'}
        plans={planList}
        pending={create.isPending}
        error={create.error}
        onSubmit={(name, copyFrom) => create.mutate({ name, copyFrom })}
        onClose={close}
      />
      <PlanFormDialog
        open={dialog.kind === 'rename-plan'}
        plan={currentPlan}
        plans={planList}
        pending={rename.isPending}
        error={rename.error}
        onSubmit={(name) => rename.mutate(name)}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog.kind === 'delete-plan'}
        title="Delete this plan?"
        confirmLabel="Delete plan"
        pending={removePlan.isPending}
        onConfirm={() => removePlan.mutate()}
        onClose={close}
      >
        <p>“{currentPlan?.name}” and its seating are deleted. Your tables and guests stay.</p>
      </ConfirmDialog>
      <TableDialog
        eventId={event.id}
        open={dialog.kind === 'table'}
        table={dialog.kind === 'table' ? dialog.table : undefined}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog.kind === 'delete-table'}
        title="Delete this table?"
        confirmLabel="Delete table"
        pending={removeTable.isPending}
        onConfirm={() => dialog.kind === 'delete-table' && removeTable.mutate(dialog.table.id)}
        onClose={close}
      >
        <p>
          {dialog.kind === 'delete-table' ? dialog.table.name : ''} is removed from every plan, and its guests become
          unseated.
        </p>
      </ConfirmDialog>
    </>
  )
}

function WorkflowButtons({
  status,
  isOwner,
  pending,
  onAction,
}: {
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED'
  isOwner: boolean
  pending: boolean
  onAction: (action: PlanAction) => void
}) {
  const buttons: { action: PlanAction; primary?: boolean; label?: string }[] = []
  if (status === 'DRAFT' && !isOwner) buttons.push({ action: 'submit', primary: true })
  if (status === 'DRAFT' && isOwner) buttons.push({ action: 'submit' })
  if (isOwner && status !== 'APPROVED') buttons.push({ action: 'approve', primary: true })
  if (status === 'SUBMITTED') buttons.push({ action: 'reopen', label: isOwner ? 'Reopen plan' : 'Withdraw submission' })
  if (status === 'APPROVED' && isOwner) buttons.push({ action: 'reopen' })
  return (
    <>
      {buttons.map((b) => (
        <Button
          key={b.action}
          className="no-print"
          variant={b.primary ? 'primary' : 'secondary'}
          loading={pending}
          onClick={() => onAction(b.action)}
        >
          {b.label ?? ACTION_LABELS[b.action]}
        </Button>
      ))}
    </>
  )
}
