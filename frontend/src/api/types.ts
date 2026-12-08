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
