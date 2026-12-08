import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Navigate, useSearchParams } from 'react-router-dom'
import { getMe, login } from '@/api/auth'
import { errorMessage, isApiError } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import { Alert, Button, TextField } from '@/components/ui'
import { safeNextPath } from '@/lib/safeRedirect'
import { usePageTitle } from '@/lib/usePageTitle'
import { useMe } from './useMe'

export function LoginPage() {
  usePageTitle('Sign in')
  const [searchParams] = useSearchParams()
  const next = safeNextPath(searchParams.get('next')) // never trust ?next= blindly
  const queryClient = useQueryClient()
  const me = useMe()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  const signIn = useMutation({
    mutationFn: () => login(username.trim(), password),
    onSuccess: async () => {
      // Forget anything cached for a previous user, then load the new one.
      queryClient.removeQueries()
      await queryClient.fetchQuery({ queryKey: queryKeys.me, queryFn: getMe, staleTime: 0 })
    },
    onError: () => setPassword(''),
  })

  if (me.data) return <Navigate to={next} replace />

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    signIn.mutate()
  }

  const error = signIn.error
  const usernameError = isApiError(error) ? error.fieldError('username') : undefined
  const passwordError = isApiError(error) ? error.fieldError('password') : undefined

  return (
    <main className="auth-page">
      <section className="auth-hero">
        <div className="auth-hero__eyebrow">Wedding management</div>
        <div>
          <div className="auth-hero__ornament" aria-hidden="true">
            <span className="auth-hero__ornament-line" />
            <svg width="10" height="10" viewBox="0 0 10 10">
              <path d="M5 0 L10 5 L5 10 L0 5 Z" fill="#C9A45C" />
            </svg>
          </div>
          <h1 className="auth-hero__title">Engagement Planner</h1>
          <p className="auth-hero__text">Guests, invitations, seating and messages, all in one place.</p>
        </div>
        <div />
      </section>

      <section className="auth-panel">
        <form className="form auth-form" onSubmit={handleSubmit} noValidate>
          <div>
            <h2 className="auth-form__title">Admin sign in</h2>
            <p className="auth-form__subtitle">
              For the couple and their planners. Guests don&apos;t need an account: they use their own
              invitation link.
            </p>
          </div>
          {error && !usernameError && !passwordError && <Alert>{errorMessage(error)}</Alert>}
          <TextField
            label="Username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            error={usernameError}
          />
          <TextField
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={passwordError}
          />
          <Button type="submit" variant="primary" loading={signIn.isPending} disabled={!username || !password}>
            Sign in
          </Button>
        </form>
      </section>
    </main>
  )
}
