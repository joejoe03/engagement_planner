import { useMemo, useState, type FormEvent } from 'react'
import { isApiError, errorMessage } from '@/api/errors'
import type { Event, EventInput } from '@/api/types'
import { Alert, Button, SelectField, TextField } from '@/components/ui'
import { utcIsoToZonedLocal, zonedLocalToUtcIso } from '@/lib/datetime'
import { browserTimezone, listTimezones } from '@/lib/timezones'

interface EventFormProps {
  /** Present when editing; absent when creating. */
  initial?: Event
  submitLabel: string
  pending: boolean
  error: unknown
  onSubmit: (input: EventInput) => void
  onCancel?: () => void
}

export function EventForm({ initial, submitLabel, pending, error, onSubmit, onCancel }: EventFormProps) {
  const [name, setName] = useState(initial?.name ?? '')
  const [venue, setVenue] = useState(initial?.venue ?? '')
  const [timezone, setTimezone] = useState(initial?.timezone ?? browserTimezone())
  const [startsLocal, setStartsLocal] = useState(
    initial ? utcIsoToZonedLocal(initial.starts_at, initial.timezone) : '',
  )
  const [startsError, setStartsError] = useState<string>()

  const timezones = useMemo(() => {
    const all = listTimezones()
    return all.includes(timezone) ? all : [timezone, ...all]
  }, [timezone])

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setStartsError(undefined)
    let startsAt: string
    try {
      // The time typed is the wall-clock time in the EVENT's timezone.
      startsAt = zonedLocalToUtcIso(startsLocal, timezone)
    } catch (e) {
      setStartsError(e instanceof Error ? e.message : 'Enter a valid date and time.')
      return
    }
    onSubmit({ name: name.trim(), venue: venue.trim(), timezone, starts_at: startsAt })
  }

  const fieldError = (field: string) => (isApiError(error) ? error.fieldError(field) : undefined)
  const hasFieldErrors = isApiError(error) && Object.keys(error.fields).length > 0

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {error != null && !hasFieldErrors && <Alert>{errorMessage(error)}</Alert>}
      <TextField
        label="Event name"
        name="name"
        required
        maxLength={200}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={fieldError('name')}
      />
      <div className="form__row">
        <SelectField
          label="Timezone"
          name="timezone"
          required
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          error={fieldError('timezone')}
          hint="Times are entered and shown in this timezone."
        >
          {timezones.map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Starts at"
          name="starts_at"
          type="datetime-local"
          required
          value={startsLocal}
          onChange={(e) => setStartsLocal(e.target.value)}
          error={startsError ?? fieldError('starts_at')}
        />
      </div>
      <TextField
        label="Venue"
        name="venue"
        maxLength={200}
        value={venue}
        onChange={(e) => setVenue(e.target.value)}
        error={fieldError('venue')}
      />
      <div className="form__actions">
        <Button type="submit" variant="primary" loading={pending} disabled={!name.trim() || !startsLocal}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  )
}
