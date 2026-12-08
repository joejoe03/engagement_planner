import type {
  Affiliation,
  AuditType,
  InvitationStatus,
  MessageStatus,
  PlanStatus,
  Role,
  RsvpStatus,
  Side,
} from '@/api/types'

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

export const INVITATION_LABELS: Record<InvitationStatus, string> = {
  CREATED: 'Not sent',
  SENT: 'Sent',
  VIEWED: 'Viewed',
  REVOKED: 'Revoked',
}
export const INVITATION_STATUSES: InvitationStatus[] = ['CREATED', 'SENT', 'VIEWED', 'REVOKED']
export const INVITATION_BADGE: Record<InvitationStatus, 'success' | 'warning' | 'danger' | 'muted' | 'primary'> = {
  CREATED: 'muted',
  SENT: 'warning',
  VIEWED: 'success',
  REVOKED: 'danger',
}

export const MESSAGE_LABELS: Record<MessageStatus, string> = {
  QUEUED: 'Queued',
  SENT: 'Sent',
  DELIVERED: 'Delivered',
  FAILED: 'Failed',
}
export const MESSAGE_STATUSES: MessageStatus[] = ['QUEUED', 'SENT', 'DELIVERED', 'FAILED']
export const MESSAGE_BADGE: Record<MessageStatus, 'success' | 'warning' | 'danger' | 'muted'> = {
  QUEUED: 'muted',
  SENT: 'warning',
  DELIVERED: 'success',
  FAILED: 'danger',
}

/** Why a bulk action skipped a guest. */
export const SKIP_REASONS: Record<string, string> = {
  no_sender: 'no sender is set for their side (see Team)',
  sender_not_connected: "the sender hasn't connected a WhatsApp number",
  invitation_revoked: 'the link is revoked',
}

export const AUDIT_TYPE_LABELS: Record<AuditType, string> = {
  rsvp: 'RSVP',
  invitation: 'Invitation',
  seating: 'Seating',
  whatsapp: 'WhatsApp',
  guest: 'Guest',
  team: 'Team',
  security: 'Security',
}
export const AUDIT_TYPES: AuditType[] = ['rsvp', 'invitation', 'seating', 'whatsapp', 'guest', 'team', 'security']
export const AUDIT_TYPE_BADGE: Record<AuditType, 'primary' | 'success' | 'warning' | 'danger' | 'muted'> = {
  rsvp: 'success',
  invitation: 'primary',
  seating: 'warning',
  whatsapp: 'primary',
  guest: 'muted',
  team: 'muted',
  security: 'danger',
}

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  DRAFT: 'Draft, not approved',
  SUBMITTED: 'Waiting for approval',
  APPROVED: 'Approved',
}
export const PLAN_STATUS_BADGE: Record<PlanStatus, 'success' | 'warning' | 'muted'> = {
  DRAFT: 'warning',
  SUBMITTED: 'muted',
  APPROVED: 'success',
}
