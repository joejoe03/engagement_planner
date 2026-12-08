/** Every in-app URL, in one place. Ids are encoded because they come from the server. */
export const paths = {
  home: '/',
  login: '/login',
  event: (eventId: string) => `/events/${encodeURIComponent(eventId)}`,
  eventTeam: (eventId: string) => `/events/${encodeURIComponent(eventId)}/team`,
}
