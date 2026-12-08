import { apiRequest } from './client'
import type { Event, EventInput, Page } from './types'

const eventPath = (eventId: string) => `/events/${encodeURIComponent(eventId)}/`

export function listEvents(page: number): Promise<Page<Event>> {
  return apiRequest('/events/', { query: { page } })
}

export function getEvent(eventId: string): Promise<Event> {
  return apiRequest(eventPath(eventId))
}

export function createEvent(input: EventInput): Promise<Event> {
  return apiRequest('/events/', { method: 'POST', body: input })
}

export function updateEvent(eventId: string, input: Partial<EventInput>): Promise<Event> {
  return apiRequest(eventPath(eventId), { method: 'PATCH', body: input })
}

export function deleteEvent(eventId: string): Promise<void> {
  return apiRequest(eventPath(eventId), { method: 'DELETE' })
}
