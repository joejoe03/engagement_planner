import { apiRequest } from './client'
import type { CreateLinksResult, Invitation, InvitationStatus, InvitationSummary, Page } from './types'

const base = (eventId: string) => `/events/${encodeURIComponent(eventId)}/invitations/`
const one = (eventId: string, id: string) => `${base(eventId)}${encodeURIComponent(id)}/`

export interface InvitationFilters {
  search?: string
  status?: InvitationStatus | ''
}

export function listInvitations(eventId: string, filters: InvitationFilters, page: number): Promise<Page<Invitation>> {
  return apiRequest(base(eventId), { query: { ...filters, page } })
}

export function getInvitationSummary(eventId: string): Promise<InvitationSummary> {
  return apiRequest(`${base(eventId)}summary/`)
}

export function createMissingLinks(eventId: string): Promise<CreateLinksResult> {
  return apiRequest(`${base(eventId)}generate/`, { method: 'POST' })
}

/** The personal link of one guest, for copying. Only requested when an admin asks for it. */
export function getInvitationLink(eventId: string, id: string): Promise<{ url: string }> {
  return apiRequest(`${one(eventId, id)}link/`)
}

export function regenerateInvitation(eventId: string, id: string): Promise<Invitation> {
  return apiRequest(`${one(eventId, id)}regenerate/`, { method: 'POST' })
}

export function revokeInvitation(eventId: string, id: string): Promise<Invitation> {
  return apiRequest(`${one(eventId, id)}revoke/`, { method: 'POST' })
}
