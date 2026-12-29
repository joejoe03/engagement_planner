import { apiRequest } from './client'
import type { Page, PlanListItem, SeatingBoard, SeatingTable, TableInput, TableLayout } from './types'

const base = (eventId: string) => `/events/${encodeURIComponent(eventId)}/seating`
const plan = (eventId: string, planId: string) => `${base(eventId)}/plans/${encodeURIComponent(planId)}/`

export function listTables(eventId: string): Promise<Page<SeatingTable>> {
  return apiRequest(`${base(eventId)}/tables/`, { query: { page_size: 100 } })
}

export function createTable(eventId: string, input: TableInput): Promise<SeatingTable> {
  return apiRequest(`${base(eventId)}/tables/`, { method: 'POST', body: input })
}

export function updateTable(eventId: string, id: string, input: Partial<TableInput & TableLayout>): Promise<SeatingTable> {
  return apiRequest(`${base(eventId)}/tables/${encodeURIComponent(id)}/`, { method: 'PATCH', body: input })
}

export function deleteTable(eventId: string, id: string): Promise<void> {
  return apiRequest(`${base(eventId)}/tables/${encodeURIComponent(id)}/`, { method: 'DELETE' })
}

export function listPlans(eventId: string): Promise<Page<PlanListItem>> {
  return apiRequest(`${base(eventId)}/plans/`)
}

/** `copyFrom` starts the new plan with another plan's seats (for guests who still attend). */
export function createPlan(eventId: string, name: string, copyFrom?: string): Promise<SeatingBoard> {
  return apiRequest(`${base(eventId)}/plans/`, {
    method: 'POST',
    body: copyFrom ? { name, copy_from: copyFrom } : { name },
  })
}

export function getBoard(eventId: string, planId: string): Promise<SeatingBoard> {
  return apiRequest(plan(eventId, planId))
}

export function renamePlan(eventId: string, planId: string, name: string): Promise<SeatingBoard> {
  return apiRequest(plan(eventId, planId), { method: 'PATCH', body: { name } })
}

export function deletePlan(eventId: string, planId: string): Promise<void> {
  return apiRequest(plan(eventId, planId), { method: 'DELETE' })
}

/** Seats a guest at a table (`tableId` null = take their seat away). Returns the updated board. */
export function seatGuest(
  eventId: string,
  planId: string,
  guestId: string,
  tableId: string | null,
  withHousehold: boolean,
): Promise<SeatingBoard> {
  return apiRequest(`${plan(eventId, planId)}seats/`, {
    method: 'POST',
    body: { guest_id: guestId, table_id: tableId, with_household: withHousehold },
  })
}

export type PlanAction = 'submit' | 'approve' | 'reopen'

export function planAction(eventId: string, planId: string, action: PlanAction): Promise<SeatingBoard> {
  return apiRequest(`${plan(eventId, planId)}${action}/`, { method: 'POST' })
}

export function planExportUrl(eventId: string, planId: string): string {
  return `/api/v1${plan(eventId, planId)}export/`
}
