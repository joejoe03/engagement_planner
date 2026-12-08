import type { Affiliation, Role, RsvpStatus, Side } from '@/api/types'

/** Text shown for API enum values. Change wording here, nowhere else. */
export const ROLE_LABELS: Record<Role, string> = {
  OWNER: 'Owner',
  EDITOR: 'Editor',
  VIEWER: 'Viewer',
}

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  OWNER: 'Everything, including event settings and team',
  EDITOR: 'Can change guests, invitations and seating',
  VIEWER: 'Read only',
}

export const SIDE_LABELS: Record<Side, string> = {
  '': 'Neither',
  BRIDE: 'Bride',
  GROOM: 'Groom',
}

export const ROLES: Role[] = ['OWNER', 'EDITOR', 'VIEWER']
export const SIDES: Side[] = ['', 'BRIDE', 'GROOM']

export const AFFILIATION_LABELS: Record<Affiliation, string> = {
  BRIDE: 'Bride',
  GROOM: 'Groom',
  BOTH: 'Both',
  NEUTRAL: 'Neutral',
}
export const AFFILIATIONS: Affiliation[] = ['BRIDE', 'GROOM', 'BOTH', 'NEUTRAL']

export const RSVP_LABELS: Record<RsvpStatus, string> = {
  PENDING: 'Pending',
  ATTENDING: 'Attending',
  NOT_ATTENDING: 'Not attending',
  CANCELLED: 'Cancelled',
}
export const RSVP_STATUSES: RsvpStatus[] = ['PENDING', 'ATTENDING', 'NOT_ATTENDING', 'CANCELLED']

/** Which badge colour each answer uses. */
export const RSVP_BADGE: Record<RsvpStatus, 'success' | 'warning' | 'danger' | 'muted'> = {
  ATTENDING: 'success',
  PENDING: 'warning',
  NOT_ATTENDING: 'danger',
  CANCELLED: 'muted',
}
