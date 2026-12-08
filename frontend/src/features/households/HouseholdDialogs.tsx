import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createHousehold, updateHousehold } from '@/api/households'
import { errorMessage, isApiError } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import type { Household, HouseholdDetail } from '@/api/types'
import { Alert, Button, Dialog, SelectField, TextField } from '@/components/ui'

export function NewHouseholdDialog({
  eventId,
  open,
  onClose,
  onCreated,
}: {
  eventId: string
  open: boolean
  onClose: () => void
  onCreated: (household: Household) => void
}) {
  return (
    <Dialog open={open} title="New household" onClose={onClose}>
      <NewHouseholdForm eventId={eventId} onClose={onClose} onCreated={onCreated} />
    </Dialog>
  )
}

function NewHouseholdForm({
  eventId,
  onClose,
  onCreated,
}: {
  eventId: string
  onClose: () => void
  onCreated: (household: Household) => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const create = useMutation({
    mutationFn: () => createHousehold(eventId, name.trim()),
    onSuccess: async (household) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.households(eventId) })
      onCreated(household)
    },
  })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    create.mutate()
  }

  const nameError = isApiError(create.error) ? create.error.fieldError('name') : undefined
  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {create.isError && !nameError && <Alert>{errorMessage(create.error)}</Alert>}
      <TextField
        label="Household name"
        name="name"
        required
        maxLength={150}
        placeholder="Haddad family"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={nameError}
      />
      <div className="form__actions">
        <Button type="submit" variant="primary" loading={create.isPending} disabled={!name.trim()}>
          Create household
        </Button>
        <Button onClick={onClose} disabled={create.isPending}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

export function EditHouseholdDialog({
  eventId,
  household,
  open,
  onClose,
}: {
  eventId: string
  household: HouseholdDetail
  open: boolean
  onClose: () => void
}) {
  return (
    <Dialog open={open} title="Edit household" onClose={onClose}>
      <EditHouseholdForm eventId={eventId} household={household} onClose={onClose} />
    </Dialog>
  )
}

function EditHouseholdForm({
  eventId,
  household,
  onClose,
}: {
  eventId: string
  household: HouseholdDetail
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(household.name)
  const [representativeId, setRepresentativeId] = useState(household.representative_id ?? '')
  const adults = household.members.filter((member) => !member.is_child)

  const save = useMutation({
    mutationFn: () =>
      updateHousehold(eventId, household.id, { name: name.trim(), representative_id: representativeId || null }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.households(eventId) })
      onClose()
    },
  })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    save.mutate()
  }

  const fieldError = (field: string) => (isApiError(save.error) ? save.error.fieldError(field) : undefined)
  const hasFieldErrors = isApiError(save.error) && Object.keys(save.error.fields).length > 0

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {save.isError && !hasFieldErrors && <Alert>{errorMessage(save.error)}</Alert>}
      <TextField
        label="Household name"
        name="name"
        required
        maxLength={150}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={fieldError('name')}
      />
      <SelectField
        label="Representative"
        name="representative_id"
        value={representativeId}
        onChange={(e) => setRepresentativeId(e.target.value)}
        error={fieldError('representative_id')}
        hint="The adult who receives the invitation link and answers for the household."
      >
        <option value="">No representative</option>
        {adults.map((member) => (
          <option key={member.id} value={member.id}>
            {member.name}
          </option>
        ))}
      </SelectField>
      <div className="form__actions">
        <Button type="submit" variant="primary" loading={save.isPending} disabled={!name.trim()}>
          Save changes
        </Button>
        <Button onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
