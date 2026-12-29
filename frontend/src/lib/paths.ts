/** Every in-app URL, in one place. Ids are encoded because they come from the server. */
export const paths = {
  home: '/',
  login: '/login',
  event: (eventId: string) => `/events/${encodeURIComponent(eventId)}`,
  eventGuests: (eventId: string) => `/events/${encodeURIComponent(eventId)}/guests`,
  eventHouseholds: (eventId: string, householdId?: string) =>
    `/events/${encodeURIComponent(eventId)}/households${householdId ? `/${encodeURIComponent(householdId)}` : ''}`,
  eventInvitations: (eventId: string) => `/events/${encodeURIComponent(eventId)}/invitations`,
  eventWhatsApp: (eventId: string) => `/events/${encodeURIComponent(eventId)}/whatsapp`,
  eventSeating: (eventId: string) => `/events/${encodeURIComponent(eventId)}/seating`,
  eventSeating3d: (eventId: string) => `/events/${encodeURIComponent(eventId)}/seating-3d`,
  eventAudit: (eventId: string) => `/events/${encodeURIComponent(eventId)}/audit`,
  eventSettings: (eventId: string) => `/events/${encodeURIComponent(eventId)}/settings`,
  eventTeam: (eventId: string) => `/events/${encodeURIComponent(eventId)}/team`,
  invite: (token: string) => `/invite/${encodeURIComponent(token)}`,
  inviteFamily: (token: string) => `/invite/${encodeURIComponent(token)}/family`,
}
