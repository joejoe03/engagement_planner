import { useId } from 'react'
import type { BoardTable, TableShape } from '@/api/types'
import { Badge, Button, SelectField } from '@/components/ui'
import type { Selected } from '../seating/TableCard'
import { tableSize } from './tableGeometry'
import type { LayoutPatch } from './useTableLayout'

interface TablePanelProps {
  tables: BoardTable[]
  table: BoardTable | undefined
  /** Seats can be changed (a draft plan, and the person may edit). */
  editable: boolean
  canManageTables: boolean
  selected: Selected | null
  /** Something to sort out with where the table stands. */
  warning: string | null
  onChooseTable: (tableId: string) => void
  onSelect: (guest: Selected) => void
  onSeatHere: () => void
  onUnseat: (guestId: string) => void
  onLayout: (patch: LayoutPatch) => void
  onEdit: () => void
  onDelete: () => void
}

/** The chosen table: who sits there, and how it stands. */
export function TablePanel(props: TablePanelProps) {
  const { tables, table, editable, canManageTables, selected, warning } = props
  const seated = table?.guests.length ?? 0
  const over = table !== undefined && seated > table.capacity
  const full = table !== undefined && seated >= table.capacity
  const selectedHere = selected !== null && table?.guests.some((g) => g.id === selected.id)

  return (
    <section className="card side-card" aria-label="Chosen table">
      <SelectField label="Table" value={table?.id ?? ''} onChange={(e) => props.onChooseTable(e.target.value)}>
        <option value="">Choose, or click one</option>
        {tables.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name} · {t.guests.length}/{t.capacity}
          </option>
        ))}
      </SelectField>

      {table && (
        <>
          <div className="side-card__head">
            <span className="person__sub">{table.label || 'No label'}</span>
            <Badge variant={over ? 'danger' : full ? 'warning' : 'success'}>
              {seated} / {table.capacity}
            </Badge>
          </div>
          <ul className="chips">
            {table.guests.map((guest) => (
              <li key={guest.id} className="chip">
                <button
                  type="button"
                  className={`chip__name ${selected?.id === guest.id ? 'chip__name--selected' : ''}`}
                  aria-pressed={selected?.id === guest.id}
                  disabled={!editable}
                  onClick={() => props.onSelect({ id: guest.id, name: guest.name })}
                >
                  {guest.name}
                </button>
                {editable && (
                  <button
                    type="button"
                    className="chip__remove"
                    aria-label={`Take ${guest.name} off ${table.name}`}
                    onClick={() => props.onUnseat(guest.id)}
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
            {seated === 0 && <li className="person__sub">No one seated yet</li>}
          </ul>
          {editable && selected && !selectedHere && (
            <Button size="small" variant="primary" disabled={full} onClick={props.onSeatHere}>
              {full ? `${table.name} is full` : `Seat ${selected.name} here`}
            </Button>
          )}
          {warning && (
            <div className="table-card__warning" role="status">
              {warning}
            </div>
          )}
          {canManageTables && <TableControls table={table} onLayout={props.onLayout} />}
          {canManageTables && (
            <div className="row-actions">
              <Button size="small" variant="ghost" onClick={props.onEdit}>
                Rename
              </Button>
              <Button size="small" variant="ghost" onClick={props.onDelete}>
                Delete
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

function TableControls({ table, onLayout }: { table: BoardTable; onLayout: (patch: LayoutPatch) => void }) {
  const { length, width } = tableSize(table)
  const round = table.shape === 'ROUND'
  const turned = ((Math.round(table.rotation) % 360) + 360) % 360
  return (
    <div className="table-controls">
      <div className="stepper" role="group" aria-label="Seats">
        <span className="field__label">Seats</span>
        <Button
          size="small"
          aria-label="One seat fewer"
          disabled={table.capacity <= Math.max(1, table.guests.length)}
          onClick={() => onLayout({ capacity: table.capacity - 1 })}
        >
          −
        </Button>
        <output>{table.capacity}</output>
        <Button
          size="small"
          aria-label="One seat more"
          disabled={table.capacity >= 100}
          onClick={() => onLayout({ capacity: table.capacity + 1 })}
        >
          +
        </Button>
      </div>
      <SelectField
        label="Shape"
        value={table.shape}
        onChange={(e) => onLayout({ shape: e.target.value as TableShape, length: null, width: null })}
      >
        <option value="ROUND">Round</option>
        <option value="RECTANGLE">Rectangular</option>
        <option value="OVAL">Oval</option>
      </SelectField>
      <Slider
        label={round ? 'Diameter' : 'Length'}
        value={length}
        min={0.6}
        max={12}
        step={0.1}
        shown={`${length.toFixed(1)} m`}
        onChange={(value) => onLayout({ length: value })}
      />
      {!round && (
        <Slider
          label="Width"
          value={width}
          min={0.6}
          max={6}
          step={0.1}
          shown={`${width.toFixed(1)} m`}
          onChange={(value) => onLayout({ width: value })}
        />
      )}
      {(table.length !== null || table.width !== null) && (
        <Button size="small" onClick={() => onLayout({ length: null, width: null })}>
          Fit size to seats
        </Button>
      )}
      <Slider
        label="Rotation"
        value={turned}
        min={0}
        max={355}
        step={5}
        shown={`${turned}°`}
        onChange={(value) => onLayout({ rotation: value })}
      />
    </div>
  )
}

function Slider({
  label,
  shown,
  onChange,
  ...range
}: {
  label: string
  shown: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}) {
  const id = useId()
  return (
    <div className="slider">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <output htmlFor={id}>{shown}</output>
      <input id={id} type="range" {...range} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  )
}
