import { apiRequest } from './client'
import type { MessageStatus, MessageSummary, Page, QueueResult, WhatsAppMessage } from './types'

const base = (eventId: string) => `/events/${encodeURIComponent(eventId)}/messages/`

export interface MessageFilters {
  search?: string
  status?: MessageStatus | ''
}

export function listMessages(eventId: string, filters: MessageFilters, page: number): Promise<Page<WhatsAppMessage>> {
  return apiRequest(base(eventId), { query: { ...filters, page } })
}

export function getMessageSummary(eventId: string): Promise<MessageSummary> {
  return apiRequest(`${base(eventId)}summary/`)
}

/** Makes missing links, then queues every invitation that was never sent. */
export function sendUnsent(eventId: string): Promise<QueueResult> {
  return apiRequest(`${base(eventId)}send/`, { method: 'POST' })
}

/** Queues one invitation (a first send, or a resend). */
export function sendInvitation(eventId: string, invitationId: string): Promise<WhatsAppMessage> {
  return apiRequest(base(eventId), {
    method: 'POST',
    body: { invitation_id: invitationId },
  })
}

export function retryFailed(eventId: string): Promise<QueueResult> {
  return apiRequest(`${base(eventId)}retry-failed/`, { method: 'POST' })
}
