import { apiRequest } from './client'
import type { Household, HouseholdDetail, Page } from './types'

const base = (eventId: string) => `/events/${encodeURIComponent(eventId)}/households/`
const one = (eventId: string, id: string) => `${base(eventId)}${encodeURIComponent(id)}/`

export function listHouseholds(eventId: string, page: number, pageSize: number): Promise<Page<Household>> {
  return apiRequest(base(eventId), { query: { page, page_size: pageSize } })
}

export function getHousehold(eventId: string, id: string): Promise<HouseholdDetail> {
  return apiRequest(one(eventId, id))
}

export function createHousehold(eventId: string, name: string): Promise<Household> {
  return apiRequest(base(eventId), { method: 'POST', body: { name } })
}

export function updateHousehold(
  eventId: string,
  id: string,
  input: { name?: string; representative_id?: string | null },
): Promise<HouseholdDetail> {
  return apiRequest(one(eventId, id), { method: 'PATCH', body: input })
}

export function deleteHousehold(eventId: string, id: string): Promise<void> {
  return apiRequest(one(eventId, id), { method: 'DELETE' })
}
