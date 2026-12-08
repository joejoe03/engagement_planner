import type { Role, Side } from '@/api/types'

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
