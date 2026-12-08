/** One place for every cache key, so invalidation is never a typo. */
export const queryKeys = {
  me: ['me'] as const,
  events: ['events'] as const,
  eventList: (page: number) => ['events', 'list', page] as const,
  event: (eventId: string) => ['events', 'detail', eventId] as const,
  members: (eventId: string) => ['events', eventId, 'members'] as const,
  memberList: (eventId: string, page: number) => ['events', eventId, 'members', page] as const,
  categories: (eventId: string) => ['events', eventId, 'categories'] as const,
  households: (eventId: string) => ['events', eventId, 'households'] as const,
  householdList: (eventId: string) => ['events', eventId, 'households', 'all'] as const,
  household: (eventId: string, id: string) => ['events', eventId, 'households', 'detail', id] as const,
  guests: (eventId: string) => ['events', eventId, 'guests'] as const,
  guestList: (eventId: string, filters: object, page: number) =>
    ['events', eventId, 'guests', 'list', filters, page] as const,
  guestCount: (eventId: string, status: string) => ['events', eventId, 'guests', 'count', status] as const,
}
