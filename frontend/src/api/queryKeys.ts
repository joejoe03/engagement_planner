/** One place for every cache key, so invalidation is never a typo. */
export const queryKeys = {
  me: ['me'] as const,
  events: ['events'] as const,
  eventList: (page: number) => ['events', 'list', page] as const,
  event: (eventId: string) => ['events', 'detail', eventId] as const,
  members: (eventId: string) => ['events', eventId, 'members'] as const,
  memberList: (eventId: string, page: number) => ['events', eventId, 'members', page] as const,
}
