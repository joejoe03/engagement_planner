import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createCategory, deleteCategory, renameCategory } from '@/api/categories'
import { errorMessage } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import type { Category } from '@/api/types'
import { Alert, Button, Dialog, EmptyState, Spinner, TextField } from '@/components/ui'
import { useCategories } from './useLookups'

interface CategoriesDialogProps {
  eventId: string
  open: boolean
  canEdit: boolean
  onClose: () => void
}

export function CategoriesDialog({ eventId, open, canEdit, onClose }: CategoriesDialogProps) {
  return (
    <Dialog open={open} title="Categories" onClose={onClose}>
      <CategoriesBody eventId={eventId} canEdit={canEdit} onClose={onClose} />
    </Dialog>
  )
}

function CategoriesBody({ eventId, canEdit, onClose }: Omit<CategoriesDialogProps, 'open'>) {
  const queryClient = useQueryClient()
  const categories = useCategories(eventId)
  const [newName, setNewName] = useState('')
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)

  // Category names show up in the guest table and the filters.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.categories(eventId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.guests(eventId) }),
    ])

  const add = useMutation({
    mutationFn: (name: string) => createCategory(eventId, name),
    onSuccess: async () => {
      setNewName('')
      await refresh()
    },
  })
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => renameCategory(eventId, id, name),
    onSuccess: async () => {
      setEditing(null)
      await refresh()
    },
  })
  const remove = useMutation({
    mutationFn: (category: Category) => deleteCategory(eventId, category.id),
    onSuccess: refresh,
  })

  const error = add.error ?? rename.error ?? remove.error

  function handleAdd(event: FormEvent) {
    event.preventDefault()
    rename.reset()
    remove.reset()
    add.mutate(newName.trim())
  }

  return (
    <>
      {error && <Alert>{errorMessage(error)}</Alert>}
      {categories.isPending && <Spinner />}
      {categories.data?.length === 0 && <EmptyState>No categories yet. Examples: Family, Friends, Colleagues.</EmptyState>}

      {categories.data && categories.data.length > 0 && (
        <ul className="divided plain-list">
          {categories.data.map((category) => (
            <li key={category.id} className="inline-controls">
              {editing?.id === category.id ? (
                <>
                  <input
                    className="field__control"
                    aria-label={`New name for ${category.name}`}
                    value={editing.name}
                    maxLength={100}
                    onChange={(e) => setEditing({ id: category.id, name: e.target.value })}
                  />
                  <Button
                    size="small"
                    variant="primary"
                    loading={rename.isPending}
                    disabled={!editing.name.trim()}
                    onClick={() => rename.mutate({ id: category.id, name: editing.name.trim() })}
                  >
                    Save
                  </Button>
                  <Button size="small" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <>
                  <span className="grow">{category.name}</span>
                  {canEdit && (
                    <>
                      <Button
                        size="small"
                        variant="ghost"
                        onClick={() => {
                          add.reset()
                          remove.reset()
                          setEditing({ id: category.id, name: category.name })
                        }}
                      >
                        Rename
                      </Button>
                      <Button
                        size="small"
                        variant="ghost"
                        loading={remove.isPending && remove.variables?.id === category.id}
                        onClick={() => {
                          add.reset()
                          rename.reset()
                          remove.mutate(category)
                        }}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {canEdit && (
        <form className="form" onSubmit={handleAdd} noValidate>
          <TextField
            label="New category"
            name="category"
            maxLength={100}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            hint="Deleting a category keeps its guests, they just lose the label."
          />
          <div className="form__actions">
            <Button type="submit" variant="primary" loading={add.isPending} disabled={!newName.trim()}>
              Add category
            </Button>
          </div>
        </form>
      )}

      <div className="form__actions">
        <Button onClick={onClose}>Close</Button>
      </div>
    </>
  )
}
