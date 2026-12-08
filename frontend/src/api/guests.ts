import { apiRequest } from './client'
import type { Affiliation, Guest, GuestInput, ImportPreview, Page, RsvpStatus } from './types'

const base = (eventId: string) => `/events/${encodeURIComponent(eventId)}/guests/`
const one = (eventId: string, id: string) => `${base(eventId)}${encodeURIComponent(id)}/`

export interface GuestFilters {
  search?: string
  category?: string
  affiliation?: Affiliation | ''
  rsvp_status?: RsvpStatus | ''
}

export function listGuests(
  eventId: string,
  filters: GuestFilters,
  page: number,
  pageSize?: number,
): Promise<Page<Guest>> {
  return apiRequest(base(eventId), { query: { ...filters, page, page_size: pageSize } })
}

export function createGuest(eventId: string, input: GuestInput): Promise<Guest> {
  return apiRequest(base(eventId), { method: 'POST', body: input })
}

export function updateGuest(eventId: string, id: string, input: Partial<GuestInput>): Promise<Guest> {
  return apiRequest(one(eventId, id), { method: 'PATCH', body: input })
}

export function deleteGuest(eventId: string, id: string): Promise<void> {
  return apiRequest(one(eventId, id), { method: 'DELETE' })
}

/** Checks (dryRun) or performs a CSV import. Throws an ApiError with rowErrors if any row is bad. */
export function importGuests(eventId: string, file: File, dryRun: boolean): Promise<ImportPreview> {
  const form = new FormData()
  form.append('file', file)
  return apiRequest(`${base(eventId)}import/`, {
    method: 'POST',
    body: form,
    query: { dry_run: dryRun ? 'true' : undefined },
  })
}

/** A plain link: the browser downloads it with the session cookie, so no JavaScript touches the file. */
export function exportGuestsUrl(eventId: string): string {
  return `/api/v1${base(eventId)}export/`
}
