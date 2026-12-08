import { useState, type FormEvent } from 'react'
import { errorMessage, isApiError } from '@/api/errors'
import type { MemberCreateInput, Role, Side } from '@/api/types'
import { Alert, Button, CheckboxField, SelectField, TextField } from '@/components/ui'
import { ROLES, ROLE_DESCRIPTIONS, ROLE_LABELS, SIDES, SIDE_LABELS } from '@/lib/labels'

interface AddMemberFormProps {
  pending: boolean
  error: unknown
  onSubmit: (input: MemberCreateInput, reset: () => void) => void
}

export function AddMemberForm({ pending, error, onSubmit }: AddMemberFormProps) {
  const [username, setUsername] = useState('')
  const [role, setRole] = useState<Role>('EDITOR')
  const [sendsFor, setSendsFor] = useState<Side>('')
  const [isDefaultSender, setIsDefaultSender] = useState(false)

  function reset() {
    setUsername('')
    setRole('EDITOR')
    setSendsFor('')
    setIsDefaultSender(false)
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onSubmit(
      { username: username.trim(), role, sends_for: sendsFor, is_default_sender: isDefaultSender },
      reset,
    )
  }

  const fieldError = (field: string) => (isApiError(error) ? error.fieldError(field) : undefined)
  const hasFieldErrors = isApiError(error) && Object.keys(error.fields).length > 0

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {error != null && !hasFieldErrors && <Alert>{errorMessage(error)}</Alert>}
      <div className="form__row">
        <TextField
          label="Username"
          name="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          error={fieldError('username')}
          hint="The person needs an account already."
        />
        <SelectField
          label="Role"
          name="role"
          value={role}
          onChange={(e) => setRole(e.target.value as Role)}
          error={fieldError('role')}
          hint={ROLE_DESCRIPTIONS[role]}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Sends invitations for"
          name="sends_for"
          value={sendsFor}
          onChange={(e) => setSendsFor(e.target.value as Side)}
          error={fieldError('sends_for')}
        >
          {SIDES.map((s) => (
            <option key={s || 'none'} value={s}>
              {SIDE_LABELS[s]}
            </option>
          ))}
        </SelectField>
      </div>
      <CheckboxField
        label="Default sender (used when a guest has no specific sender)"
        name="is_default_sender"
        checked={isDefaultSender}
        onChange={(e) => setIsDefaultSender(e.target.checked)}
        error={fieldError('is_default_sender')}
      />
      <div className="form__actions">
        <Button type="submit" variant="primary" loading={pending} disabled={!username.trim()}>
          Add to event
        </Button>
      </div>
    </form>
  )
}
