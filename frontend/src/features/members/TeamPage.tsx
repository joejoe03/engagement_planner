import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '@/api/errors'
import { addMember, listMembers, removeMember, updateMember } from '@/api/members'
import { queryKeys } from '@/api/queryKeys'
import type { Member, MemberCreateInput, Role } from '@/api/types'
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, PageHeader, Pagination, Spinner } from '@/components/ui'
import { ROLES, ROLE_LABELS, SIDE_LABELS } from '@/lib/labels'
import { usePageTitle } from '@/lib/usePageTitle'
import { useCurrentUser } from '@/features/auth/useMe'
import { useEvent } from '@/features/events/useEvent'
import { AddMemberForm } from './AddMemberForm'

export function TeamPage() {
  usePageTitle('Team')
  const event = useEvent()
  const currentUser = useCurrentUser()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [toRemove, setToRemove] = useState<Member | null>(null)
  const isOwner = event.role === 'OWNER'

  const members = useQuery({
    queryKey: queryKeys.memberList(event.id, page),
    queryFn: () => listMembers(event.id, page),
    placeholderData: keepPreviousData,
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.members(event.id) })

  const add = useMutation({
    mutationFn: (variables: { input: MemberCreateInput; reset: () => void }) =>
      addMember(event.id, variables.input),
    onSuccess: async (_member, variables) => {
      variables.reset()
      await refresh()
    },
  })

  const changeRole = useMutation({
    mutationFn: (variables: { member: Member; role: Role }) =>
      updateMember(event.id, variables.member.id, { role: variables.role }),
    onSuccess: async () => {
      await refresh()
      // My own role may have changed.
      await queryClient.invalidateQueries({ queryKey: queryKeys.event(event.id) })
    },
  })

  const remove = useMutation({
    mutationFn: (member: Member) => removeMember(event.id, member.id),
    onSuccess: async () => {
      setToRemove(null)
      await refresh()
    },
    onError: () => setToRemove(null),
  })

  const actionError = changeRole.error ?? remove.error

  return (
    <>
      <PageHeader title="Team" subtitle="People who can manage this event, and what they may do." />

      {actionError && <Alert>{errorMessage(actionError)}</Alert>}

      {isOwner && (
        <Card title="Add a team member">
          <AddMemberForm
            pending={add.isPending}
            error={add.error}
            onSubmit={(input, reset) => add.mutate({ input, reset })}
          />
        </Card>
      )}

      {members.isPending && <Spinner />}
      {members.isError && <Alert>{errorMessage(members.error)}</Alert>}
      {members.data && members.data.results.length === 0 && <EmptyState>No team members yet.</EmptyState>}

      {members.data && members.data.results.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Role</th>
                  <th scope="col">Sends for</th>
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {members.data.results.map((member) => (
                  <tr key={member.id}>
                    <td>
                      {member.user.full_name || member.user.username}
                      {member.user.id === currentUser.id && ' (you)'}
                      <br />
                      <small>@{member.user.username}</small>
                    </td>
                    <td>
                      {isOwner ? (
                        <select
                          className="field__control"
                          aria-label={`Role of ${member.user.username}`}
                          value={member.role}
                          disabled={changeRole.isPending}
                          onChange={(e) => {
                            remove.reset()
                            changeRole.mutate({ member, role: e.target.value as Role })
                          }}
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        ROLE_LABELS[member.role]
                      )}
                    </td>
                    <td>
                      {SIDE_LABELS[member.sends_for]}{' '}
                      {member.is_default_sender && <Badge variant="success">Default sender</Badge>}
                    </td>
                    <td>
                      {isOwner && (
                        <Button
                          size="small"
                          variant="ghost"
                          onClick={() => {
                            changeRole.reset()
                            setToRemove(member)
                          }}
                        >
                          Remove
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} count={members.data.count} onChange={setPage} />
        </>
      )}

      <ConfirmDialog
        open={toRemove !== null}
        title="Remove this person?"
        confirmLabel="Remove"
        pending={remove.isPending}
        onConfirm={() => toRemove && remove.mutate(toRemove)}
        onClose={() => setToRemove(null)}
      >
        <p>
          {toRemove?.user.full_name || toRemove?.user.username} will lose access to “{event.name}”.
        </p>
      </ConfirmDialog>
    </>
  )
}
