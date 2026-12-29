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
  invitations: (eventId: string) => ['events', eventId, 'invitations'] as const,
  invitationList: (eventId: string, filters: object, page: number) =>
    ['events', eventId, 'invitations', 'list', filters, page] as const,
  invitationSummary: (eventId: string) => ['events', eventId, 'invitations', 'summary'] as const,
  messages: (eventId: string) => ['events', eventId, 'messages'] as const,
  messageList: (eventId: string, filters: object, page: number) =>
    ['events', eventId, 'messages', 'list', filters, page] as const,
  messageSummary: (eventId: string) => ['events', eventId, 'messages', 'summary'] as const,
  whatsappSession: ['whatsapp-session'] as const,
  publicInvite: (token: string) => ['invite', token] as const,
  dashboard: (eventId: string) => ['events', eventId, 'dashboard'] as const,
  audit: (eventId: string) => ['events', eventId, 'audit'] as const,
  auditList: (eventId: string, filters: object, page: number) =>
    ['events', eventId, 'audit', 'list', filters, page] as const,
  seating: (eventId: string) => ['events', eventId, 'seating'] as const,
  seatingTables: (eventId: string) => ['events', eventId, 'seating', 'tables'] as const,
  seatingPlans: (eventId: string) => ['events', eventId, 'seating', 'plans'] as const,
  seatingBoards: (eventId: string) => ['events', eventId, 'seating', 'board'] as const,
  seatingBoard: (eventId: string, planId: string) => ['events', eventId, 'seating', 'board', planId] as const,
  guestStats: (eventId: string) => ['events', eventId, 'guests', 'stats'] as const,
}
