import { useState, type FormEvent } from 'react'
import { errorMessage, isApiError } from '@/api/errors'
import type { PlanListItem } from '@/api/types'
import { Alert, Button, Dialog, SelectField, TextField } from '@/components/ui'

interface PlanFormDialogProps {
  open: boolean
  /** Present when renaming. */
  plan?: PlanListItem
  plans: PlanListItem[]
  pending: boolean
  error: unknown
  onSubmit: (name: string, copyFrom?: string) => void
  onClose: () => void
}

/** Create a plan (optionally as a copy of another) or rename one. */
export function PlanFormDialog({ open, plan, plans, pending, error, onSubmit, onClose }: PlanFormDialogProps) {
  return (
    <Dialog open={open} title={plan ? 'Rename plan' : 'New seating plan'} onClose={onClose}>
      <PlanForm plan={plan} plans={plans} pending={pending} error={error} onSubmit={onSubmit} onClose={onClose} />
    </Dialog>
  )
}

function PlanForm({ plan, plans, pending, error, onSubmit, onClose }: Omit<PlanFormDialogProps, 'open'>) {
  const [name, setName] = useState(plan?.name ?? '')
  const [copyFrom, setCopyFrom] = useState('')

  const nameError = isApiError(error) ? error.fieldError('name') : undefined
  const hasFieldErrors = isApiError(error) && Object.keys(error.fields).length > 0

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onSubmit(name.trim(), copyFrom || undefined)
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {error != null && !hasFieldErrors && <Alert>{errorMessage(error)}</Alert>}
      <TextField
        label="Plan name"
        name="name"
        required
        maxLength={150}
        placeholder="Plan A"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={nameError}
      />
      {!plan && plans.length > 0 && (
        <SelectField
          label="Start from"
          name="copy_from"
          value={copyFrom}
          onChange={(e) => setCopyFrom(e.target.value)}
          hint="A copy keeps the seats of guests who still attend."
        >
          <option value="">An empty plan</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              A copy of {p.name}
            </option>
          ))}
        </SelectField>
      )}
      <div className="form__actions">
        <Button type="submit" variant="primary" loading={pending} disabled={!name.trim()}>
          {plan ? 'Save name' : 'Create plan'}
        </Button>
        <Button onClick={onClose} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
