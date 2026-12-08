import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { answerRsvp, getPublicInvitation } from '@/api/publicInvite'
import { queryKeys } from '@/api/queryKeys'
import type { RsvpAnswer } from '@/api/types'

/** The token of the link that was opened, straight from the URL. */
export function useToken(): string {
  const { token = '' } = useParams()
  return token
}

export function usePublicInvitation(token: string) {
  return useQuery({
    queryKey: queryKeys.publicInvite(token),
    queryFn: () => getPublicInvitation(token),
    retry: false, // an invalid link will not become valid by retrying
    refetchOnWindowFocus: false,
  })
}

/** Sends an answer. The server replies with the updated invitation, which replaces the cached one. */
export function useAnswer(token: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ status, guestId }: { status: RsvpAnswer; guestId?: string }) => answerRsvp(token, status, guestId),
    onSuccess: (data) => queryClient.setQueryData(queryKeys.publicInvite(token), data),
    // e.g. the event just started: reload so the page shows the locked state.
    onError: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.publicInvite(token),
      }),
  })
}
