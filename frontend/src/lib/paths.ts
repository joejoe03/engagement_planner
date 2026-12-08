/** Every in-app URL, in one place. Ids are encoded because they come from the server. */
export const paths = {
  home: '/',
  login: '/login',
  event: (eventId: string) => `/events/${encodeURIComponent(eventId)}`,
  eventGuests: (eventId: string) => `/events/${encodeURIComponent(eventId)}/guests`,
  eventHouseholds: (eventId: string, householdId?: string) =>
    `/events/${encodeURIComponent(eventId)}/households${householdId ? `/${encodeURIComponent(householdId)}` : ''}`,
  eventTeam: (eventId: string) => `/events/${encodeURIComponent(eventId)}/team`,
}
