import { apiRequest } from './client'
import type { Member, MemberCreateInput, MemberUpdateInput, Page } from './types'

const membersPath = (eventId: string) => `/events/${encodeURIComponent(eventId)}/members/`
const memberPath = (eventId: string, memberId: string) =>
  `${membersPath(eventId)}${encodeURIComponent(memberId)}/`

export function listMembers(eventId: string, page: number): Promise<Page<Member>> {
  return apiRequest(membersPath(eventId), { query: { page } })
}

export function addMember(eventId: string, input: MemberCreateInput): Promise<Member> {
  return apiRequest(membersPath(eventId), { method: 'POST', body: input })
}

export function updateMember(eventId: string, memberId: string, input: MemberUpdateInput): Promise<Member> {
  return apiRequest(memberPath(eventId, memberId), { method: 'PATCH', body: input })
}

export function removeMember(eventId: string, memberId: string): Promise<void> {
  return apiRequest(memberPath(eventId, memberId), { method: 'DELETE' })
}
