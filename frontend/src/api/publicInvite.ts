import { apiRequest } from './client'
import type { PublicInvitation, RsvpAnswer } from './types'

/** The pages guests open from their personal link. No login: the token in the URL is the key. */
const url = (token: string) => `/invite/${encodeURIComponent(token)}/`

export function getPublicInvitation(token: string): Promise<PublicInvitation> {
  return apiRequest(url(token), { public: true })
}

/** `guestId` is only for answering on behalf of a child. */
export function answerRsvp(token: string, status: RsvpAnswer, guestId?: string): Promise<PublicInvitation> {
  return apiRequest(`${url(token)}rsvp/`, {
    method: 'POST',
    public: true,
    body: guestId ? { status, guest_id: guestId } : { status },
  })
}
