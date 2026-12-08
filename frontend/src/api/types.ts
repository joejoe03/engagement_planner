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

/** Every list endpoint is paginated like this. */
export interface Page<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

/** Must match PAGE_SIZE in the backend settings. */
export const PAGE_SIZE = 50
