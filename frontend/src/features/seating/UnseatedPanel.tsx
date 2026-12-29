import { useState } from 'react'
import type { UnseatedGuest } from '@/api/types'
import { CheckboxField } from '@/components/ui'
import type { Selected } from './TableCard'

interface UnseatedPanelProps {
  guests: UnseatedGuest[]
  confirmed: number
  editable: boolean
  /** How to seat someone, when it differs from the table cards. */
  hint?: string
  selected: Selected | null
  /** A seated guest is being dragged: this panel becomes a place to drop them (to take their seat away). */
  draggingSeated: boolean
  withHousehold: boolean
  onWithHousehold: (value: boolean) => void
  onSelect: (guest: Selected) => void
  onDragGuest: (guestId: string | null) => void
  onDropToUnseat: () => void
}

export function UnseatedPanel({
  guests,
  confirmed,
  editable,
  hint = 'Drag a guest onto a table, or select a guest and press “Seat here”.',
  selected,
  draggingSeated,
  withHousehold,
  onWithHousehold,
  onSelect,
  onDragGuest,
  onDropToUnseat,
}: UnseatedPanelProps) {
  const [search, setSearch] = useState('')
  const shown = guests.filter((g) => g.name.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <section
      className={`card side-card unseated no-print ${draggingSeated ? 'unseated--target' : ''}`.trim()}
      aria-label="Unseated guests"
      onDragOver={(event) => {
        if (editable && draggingSeated) event.preventDefault()
      }}
      onDrop={(event) => {
        event.preventDefault()
        if (editable && draggingSeated) onDropToUnseat()
      }}
    >
      <div className="side-card__head">
        <h2>Unseated</h2>
        <span className="muted">
          {guests.length} of {confirmed} confirmed
        </span>
      </div>
      <p className="note">
        {editable
          ? `${hint} Only confirmed guests appear here.`
          : 'Only confirmed guests appear here.'}
      </p>
      {editable && (
        <CheckboxField
          label="Seat their household together"
          checked={withHousehold}
          onChange={(e) => onWithHousehold(e.target.checked)}
        />
      )}
      {guests.length > 6 && (
        <input
          className="field__control"
          type="search"
          aria-label="Search unseated guests"
          placeholder="Search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      <ul className="chips chips--column">
        {shown.map((guest) => (
          <li
            key={guest.id}
            className="chip chip--wide"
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
            {guest.household_name && <span className="person__sub">{guest.household_name}</span>}
          </li>
        ))}
        {shown.length === 0 && (
          <li className="person__sub">
            {guests.length === 0 ? 'Everyone who accepted has a seat.' : 'No one matches.'}
          </li>
        )}
      </ul>
    </section>
  )
}
