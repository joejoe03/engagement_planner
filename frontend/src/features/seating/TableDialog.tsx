import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { errorMessage, isApiError } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import { createTable, updateTable } from '@/api/seating'
import type { SeatingTable } from '@/api/types'
import { Alert, Button, Dialog, TextField } from '@/components/ui'

interface TableDialogProps {
  eventId: string
  open: boolean
  /** Present when editing. */
  table?: SeatingTable
  onClose: () => void
}

export function TableDialog({ eventId, open, table, onClose }: TableDialogProps) {
  return (
    <Dialog open={open} title={table ? `Edit ${table.name}` : 'Add a table'} onClose={onClose}>
      <TableForm eventId={eventId} table={table} onClose={onClose} />
    </Dialog>
  )
}

function TableForm({ eventId, table, onClose }: Omit<TableDialogProps, 'open'>) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(table?.name ?? '')
  const [label, setLabel] = useState(table?.label ?? '')
  const [capacity, setCapacity] = useState(String(table?.capacity ?? 8))

  const save = useMutation({
    mutationFn: () => {
      const input = { name: name.trim(), label: label.trim(), capacity: Number(capacity) }
      return table ? updateTable(eventId, table.id, input) : createTable(eventId, input)
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.seating(eventId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(eventId) }),
      ])
      onClose()
    },
  })

  const fieldError = (field: string) => (isApiError(save.error) ? save.error.fieldError(field) : undefined)
  const hasFieldErrors = isApiError(save.error) && Object.keys(save.error.fields).length > 0

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    save.mutate()
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {save.isError && !hasFieldErrors && <Alert>{errorMessage(save.error)}</Alert>}
      <TextField
        label="Table name"
        name="name"
        required
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={fieldError('name')}
      />
      <TextField
        label="Who sits here (optional)"
        name="label"
        maxLength={100}
        placeholder="Bride's family"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        error={fieldError('label')}
      />
      <TextField
        label="Seats"
        name="capacity"
        type="number"
        min={1}
        max={100}
        required
        value={capacity}
        onChange={(e) => setCapacity(e.target.value)}
        error={fieldError('capacity')}
      />
      <div className="form__actions">
        <Button type="submit" variant="primary" loading={save.isPending} disabled={!name.trim() || !capacity}>
          {table ? 'Save changes' : 'Add table'}
        </Button>
        <Button onClick={onClose} disabled={save.isPending}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
