import { useState, type FormEvent } from 'react'
import { errorMessage, isApiError } from '@/api/errors'
import type { Affiliation, Category, Guest, GuestInput, Household } from '@/api/types'
import { Alert, Button, SelectField, TextField } from '@/components/ui'
import { AFFILIATIONS, AFFILIATION_LABELS } from '@/lib/labels'

interface GuestFormProps {
  /** Present when editing. */
  initial?: Guest
  /** Preselected household when adding a member from the household screen. */
  defaultHouseholdId?: string
  categories: Category[]
  households: Household[]
  pending: boolean
  error: unknown
  onSubmit: (input: GuestInput) => void
  onCancel: () => void
}

export function GuestForm({
  initial,
  defaultHouseholdId,
  categories,
  households,
  pending,
  error,
  onSubmit,
  onCancel,
}: GuestFormProps) {
  const [name, setName] = useState(initial?.name ?? '')
  const [phone, setPhone] = useState(initial?.phone ?? '')
  const [age, setAge] = useState(initial?.age == null ? '' : String(initial.age))
  const [affiliation, setAffiliation] = useState<Affiliation>(initial?.affiliation ?? 'NEUTRAL')
  const [categoryId, setCategoryId] = useState(initial?.category_id ?? '')
  const [householdId, setHouseholdId] = useState(initial?.household_id ?? defaultHouseholdId ?? '')

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onSubmit({
      name: name.trim(),
      phone: phone.trim(),
      age: age === '' ? null : Number(age),
      affiliation,
      category_id: categoryId || null,
      household_id: householdId || null,
    })
  }

  const fieldError = (field: string) => (isApiError(error) ? error.fieldError(field) : undefined)
  const hasFieldErrors = isApiError(error) && Object.keys(error.fields).length > 0

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {error != null && !hasFieldErrors && <Alert>{errorMessage(error)}</Alert>}
      <TextField
        label="Full name"
        name="name"
        required
        maxLength={150}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={fieldError('name')}
      />
      <div className="form__row">
        <TextField
          label="WhatsApp number"
          name="phone"
          type="tel"
          autoComplete="off"
          placeholder="+447700900123"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={fieldError('phone')}
          hint="International format. Required for guests aged 18 or over."
        />
        <TextField
          label="Age"
          name="age"
          type="number"
          min={0}
          max={120}
          value={age}
          onChange={(e) => setAge(e.target.value)}
          error={fieldError('age')}
          hint="Under 18 counts as a child."
        />
      </div>
      <div className="form__row">
        <SelectField
          label="Side"
          name="affiliation"
          value={affiliation}
          onChange={(e) => setAffiliation(e.target.value as Affiliation)}
          error={fieldError('affiliation')}
        >
          {AFFILIATIONS.map((value) => (
            <option key={value} value={value}>
              {AFFILIATION_LABELS[value]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Category"
          name="category_id"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          error={fieldError('category_id')}
        >
          <option value="">No category</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Household"
          name="household_id"
          value={householdId}
          onChange={(e) => setHouseholdId(e.target.value)}
          error={fieldError('household_id')}
        >
          <option value="">No household</option>
          {households.map((household) => (
            <option key={household.id} value={household.id}>
              {household.name}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="form__actions">
        <Button type="submit" variant="primary" loading={pending} disabled={!name.trim()}>
          {initial ? 'Save changes' : 'Add guest'}
        </Button>
        <Button onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
