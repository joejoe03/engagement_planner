import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createGuest, updateGuest } from '@/api/guests'
import { queryKeys } from '@/api/queryKeys'
import type { Guest, GuestInput } from '@/api/types'
import { Dialog, Spinner } from '@/components/ui'
import { GuestForm } from './GuestForm'
import { useCategories, useHouseholds } from './useLookups'

interface GuestFormDialogProps {
  eventId: string
  open: boolean
  /** The guest being edited; leave out to add a new one. */
  guest?: Guest
  defaultHouseholdId?: string
  onClose: () => void
}

/** Add or edit one guest. Used by the Guests page and the Households page. */
export function GuestFormDialog({ eventId, open, guest, defaultHouseholdId, onClose }: GuestFormDialogProps) {
  const queryClient = useQueryClient()
  const categories = useCategories(eventId)
  const households = useHouseholds(eventId)

  const save = useMutation({
    mutationFn: (input: GuestInput) => (guest ? updateGuest(eventId, guest.id, input) : createGuest(eventId, input)),
    onSuccess: async () => {
      // Guests appear in household member lists and counts, so refresh both.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.guests(eventId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.households(eventId) }),
      ])
      onClose()
    },
  })

  function close() {
    save.reset()
    onClose()
  }

  return (
    <Dialog open={open} title={guest ? 'Edit guest' : 'Add guest'} onClose={close} wide>
      {categories.data && households.data ? (
        <GuestForm
          initial={guest}
          defaultHouseholdId={defaultHouseholdId}
          categories={categories.data}
          households={households.data}
          pending={save.isPending}
          error={save.error}
          onSubmit={(input) => save.mutate(input)}
          onCancel={close}
        />
      ) : (
        <Spinner />
      )}
    </Dialog>
  )
}
