/** Shapes of the API's JSON. Keep in sync with system_design/docs/apis.docx. */

export type Role = 'OWNER' | 'EDITOR' | 'VIEWER'
/** Which side a member sends invitations for. Empty string = neither. */
export type Side = 'BRIDE' | 'GROOM' | ''

export interface User {
  id: string
  username: string
  full_name: string
  email: string
}

export interface MyEvent {
  id: string
  name: string
  role: Role
}

export interface Me {
  user: User
  events: MyEvent[]
}

export interface Event {
  id: string
  name: string
  starts_at: string // ISO 8601, UTC
  venue: string
  timezone: string // IANA name, e.g. "Europe/London"
  created_by_id: string
  /** The signed-in user's role. Missing right after the event is created. */
  role?: Role
}

export interface EventInput {
  name: string
  starts_at: string
  venue: string
  timezone: string
}

export interface Member {
  id: string
  user: User
  role: Role
  sends_for: Side
  is_default_sender: boolean
}

export interface MemberCreateInput {
  username: string
  role: Role
  sends_for: Side
  is_default_sender: boolean
}

export type MemberUpdateInput = Partial<Omit<MemberCreateInput, 'username'>>

export type Affiliation = 'BRIDE' | 'GROOM' | 'BOTH' | 'NEUTRAL'
export type RsvpStatus = 'PENDING' | 'ATTENDING' | 'NOT_ATTENDING' | 'CANCELLED'

export interface Category {
  id: string
  name: string
}

export interface Guest {
  id: string
  household_id: string | null
  category_id: string | null
  name: string
  phone: string
  age: number | null
  is_child: boolean
  affiliation: Affiliation
  rsvp_status: RsvpStatus
}

/** What the guest form sends. The RSVP status is never set from here. */
export interface GuestInput {
  name: string
  phone: string
  age: number | null
  affiliation: Affiliation
  category_id: string | null
  household_id: string | null
}

export interface Household {
  id: string
  name: string
  representative_id: string | null
  member_count: number
}

export interface HouseholdMember {
  id: string
  name: string
  age: number | null
  is_child: boolean
  rsvp_status: RsvpStatus
}

export interface HouseholdDetail extends Household {
  members: HouseholdMember[]
}

export interface ImportPreview {
  created: number
  errors: []
}

export type InvitationStatus = 'CREATED' | 'SENT' | 'VIEWED' | 'REVOKED'

export interface Invitation {
  id: string
  guest_id: string
  guest_name: string
  sender_id: string
  sender_name: string
  status: InvitationStatus
  /** Last 4 characters of the token, to tell rows apart. */
  token_hint: string
  sent_at: string | null
  viewed_at: string | null
  created_at: string
}

export interface InvitationSummary {
  total: number
  active: number
  sent: number
  viewed: number
  revoked: number
  /** Adult guests that have no link yet. */
  missing: number
}

/** Guests a bulk action could not handle, with why. */
export interface SkippedGuest {
  guest_id: string
  guest_name: string
  reason: string
}

export interface CreateLinksResult {
  created: number
  skipped: SkippedGuest[]
}

export interface QueueResult {
  queued: number
  skipped: SkippedGuest[]
}

export type MessageStatus = 'QUEUED' | 'SENT' | 'DELIVERED' | 'FAILED'

export interface WhatsAppMessage {
  id: string
  invitation_id: string
  guest_id: string
  guest_name: string
  phone_last4: string
  sender_name: string
  status: MessageStatus
  attempts: number
  last_error: string
  queued_at: string
  sent_at: string | null
  resend_of_id: string | null
}

export interface MessageSender {
  user_id: string
  name: string
  sends_for: Side
  is_default_sender: boolean
  connected: boolean
}

export interface MessageSummary {
  total: number
  queued: number
  sent: number
  delivered: number
  failed: number
  senders: MessageSender[]
}

export interface WhatsAppSession {
  status: 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED'
  phone_number: string
  connected: boolean
  last_connected_at: string | null
}

export interface ConnectWhatsAppInput {
  phone_number: string
  api_key: string
}

/** What a guest sees through their personal link. */
export interface PublicMember {
  id: string
  name: string
  age: number | null
  is_child: boolean
  rsvp_status: RsvpStatus
  is_me: boolean
  can_answer: boolean
}

export interface PublicInvitation {
  event: { name: string; starts_at: string; venue: string; timezone: string }
  guest: { id: string; name: string }
  rsvp_status: RsvpStatus
  /** True once the event has started: nothing can be changed any more. */
  locked: boolean
  household: { name: string; members: PublicMember[] } | null
}

export type RsvpAnswer = 'ATTENDING' | 'NOT_ATTENDING' | 'CANCELLED'

export type AuditType = 'rsvp' | 'invitation' | 'seating' | 'whatsapp' | 'guest' | 'team' | 'security'
export type AuditActorKind = 'USER' | 'GUEST' | 'SYSTEM'

export interface AuditEntry {
  id: string
  created_at: string
  type: AuditType
  /** "<type>.<what>", e.g. "rsvp.changed". */
  action: string
  actor_kind: AuditActorKind
  /** The admin's name; empty for guests and the system. */
  actor_name: string
  detail: string
  target_label: string
}

export type AttentionKey = 'failed_messages' | 'over_capacity' | 'unseated_confirmed' | 'unsent_invitations'

export type PlanStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED'

export interface PlanSummary {
  id: string
  name: string
  status: PlanStatus
  approved_by_name: string
  approved_at: string | null
  created_at: string
}

export interface Dashboard {
  /** Calendar days to the event in its own timezone. Negative once it has passed. */
  days_until: number
  guests: {
    total: number
    children: number
    attending: number
    pending: number
    not_attending: number
    cancelled: number
  }
  invitations: { sent: number; viewed: number; unsent_adults: number }
  sides: { key: 'BRIDE' | 'GROOM' | 'OTHER'; attending: number; total: number }[]
  seating: {
    plan: PlanSummary | null
    confirmed: number
    seated: number
    unseated: number
    over_capacity: number
  }
  attention: { key: AttentionKey; count: number }[]
  activity: AuditEntry[]
}

export type TableShape = 'ROUND' | 'RECTANGLE' | 'OVAL'

/** Where and how a table stands in the venue: metres from the middle of the garden, and degrees. */
export interface TableLayout {
  shape: TableShape
  x: number
  z: number
  rotation: number
  /** Null = sized to fit its seats. A round table only uses `length` (its diameter). */
  length: number | null
  width: number | null
}

export interface SeatingTable extends TableLayout {
  id: string
  name: string
  label: string
  capacity: number
}

export interface TableInput {
  name: string
  label: string
  capacity: number
}

export interface PlanListItem {
  id: string
  name: string
  status: PlanStatus
  seated: number
  created_at: string
}

export interface SeatedGuest {
  id: string
  name: string
  is_child: boolean
  household_id: string | null
}

export interface UnseatedGuest extends SeatedGuest {
  household_name: string
}

export interface BoardTable extends SeatingTable {
  /** `chair` (from 0) is picked by the server; it only matters for drawing. */
  guests: (SeatedGuest & { chair: number })[]
}

/** One plan with everything on it: the whole seating screen's data. */
export interface SeatingBoard {
  plan: PlanSummary
  tables: BoardTable[]
  unseated: UnseatedGuest[]
  stats: { confirmed: number; seated: number; unseated: number; over_capacity: number }
}

/** Every list endpoint is paginated like this. */
export interface Page<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

/** Must match the default page size in the backend (config/pagination.py). */
export const PAGE_SIZE = 50
export const MAX_PAGE_SIZE = 100
