import type { BoardTable } from '@/api/types'
import { Badge, Button } from '@/components/ui'

export interface Selected {
  id: string
  name: string
}

interface TableCardProps {
  table: BoardTable
  /** Seats can be changed (a draft plan, and the person may edit). */
  editable: boolean
  canManageTable: boolean
  selected: Selected | null
  dragging: boolean
  onSelect: (guest: Selected) => void
  onSeatHere: () => void
  onUnseat: (guestId: string) => void
  onDragGuest: (guestId: string | null) => void
  onDropGuest: () => void
  onEdit: () => void
  onDelete: () => void
}

export function TableCard({
  table,
  editable,
  canManageTable,
  selected,
  dragging,
  onSelect,
  onSeatHere,
  onUnseat,
  onDragGuest,
  onDropGuest,
  onEdit,
  onDelete,
}: TableCardProps) {
  const seated = table.guests.length
  const over = seated > table.capacity
  const full = seated >= table.capacity
  const selectedHere = selected !== null && table.guests.some((g) => g.id === selected.id)

  return (
    <section
      className={['table-card', over ? 'table-card--over' : '', dragging ? 'table-card--target' : '']
        .filter(Boolean)
        .join(' ')}
      aria-label={table.name}
      onDragOver={(event) => {
        if (editable && dragging) event.preventDefault() // allow dropping here
      }}
      onDrop={(event) => {
        event.preventDefault()
        if (editable && dragging) onDropGuest()
      }}
    >
      <div className="table-card__head">
        <div>
          <h3>{table.name}</h3>
          <div className="person__sub">{table.label || 'No label'}</div>
        </div>
        <Badge variant={over ? 'danger' : full ? 'warning' : 'success'}>
          {seated} / {table.capacity}
        </Badge>
      </div>

      <ul className="chips">
        {table.guests.map((guest) => (
          <li
            key={guest.id}
            className="chip"
            draggable={editable}
            onDragStart={(event) => {
              event.dataTransfer.setData('text/plain', guest.id)
              event.dataTransfer.effectAllowed = 'move'
              onDragGuest(guest.id)
            }}
            onDragEnd={() => onDragGuest(null)}
          >
            <button
              type="button"
              className={`chip__name ${selected?.id === guest.id ? 'chip__name--selected' : ''}`}
              aria-pressed={selected?.id === guest.id}
              disabled={!editable}
              onClick={() => onSelect({ id: guest.id, name: guest.name })}
            >
              {guest.name}
            </button>
            {editable && (
              <button
                type="button"
                className="chip__remove"
                aria-label={`Take ${guest.name} off ${table.name}`}
                onClick={() => onUnseat(guest.id)}
              >
                ×
              </button>
            )}
          </li>
        ))}
        {seated === 0 && <li className="person__sub">No one seated yet</li>}
      </ul>

      {over && (
        <div className="table-card__warning" role="alert">
          Over capacity: move {seated - table.capacity} guest{seated - table.capacity === 1 ? '' : 's'} away before
          approving.
        </div>
      )}

      {editable && selected && !selectedHere && (
        <Button size="small" variant="primary" disabled={full} onClick={onSeatHere}>
          {full ? `${table.name} is full` : `Seat ${selected.name} here`}
        </Button>
      )}

      {canManageTable && (
        <div className="row-actions">
          <Button size="small" variant="ghost" aria-label={`Edit ${table.name}`} onClick={onEdit}>
            Edit
          </Button>
          <Button size="small" variant="ghost" aria-label={`Delete ${table.name}`} onClick={onDelete}>
            Delete
          </Button>
        </div>
      )}
    </section>
  )
}
