import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { errorMessage, isApiError } from '@/api/errors'
import { queryKeys } from '@/api/queryKeys'
import { connectWhatsApp, disconnectWhatsApp, getWhatsAppSession } from '@/api/whatsapp'
import { Alert, Badge, Button, ConfirmDialog, Spinner, TextField } from '@/components/ui'

/** The signed-in admin's own WhatsApp number. The session key is typed once and never shown again. */
export function ConnectCard({ eventId }: { eventId: string }) {
  const queryClient = useQueryClient()
  const [phone, setPhone] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [confirming, setConfirming] = useState(false)

  const session = useQuery({
    queryKey: queryKeys.whatsappSession,
    queryFn: getWhatsAppSession,
  })

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.whatsappSession }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.messageSummary(eventId),
      }),
    ])

  const connect = useMutation({
    mutationFn: () => connectWhatsApp({ phone_number: phone.trim(), api_key: apiKey.trim() }),
    onSuccess: async () => {
      setApiKey('') // the key must not stay in the page
      setPhone('')
      await refresh()
    },
  })
  const disconnect = useMutation({
    mutationFn: disconnectWhatsApp,
    onSuccess: refresh,
    onSettled: () => setConfirming(false),
  })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    connect.mutate()
  }

  const error = connect.error
  const fieldError = (field: string) => (isApiError(error) ? error.fieldError(field) : undefined)
  const hasFieldErrors = isApiError(error) && Object.keys(error.fields).length > 0

  return (
    <section className="card side-card" aria-label="My WhatsApp number">
      <div className="side-card__head">
        <h2>My WhatsApp number</h2>
        {session.data && (
          <Badge variant={session.data.connected ? 'success' : 'muted'}>
            {session.data.connected ? 'Connected' : 'Not connected'}
          </Badge>
        )}
      </div>

      {session.isPending && <Spinner />}
      {session.isError && <Alert>{errorMessage(session.error)}</Alert>}
      {disconnect.isError && <Alert>{errorMessage(disconnect.error)}</Alert>}

      {session.data?.connected && (
        <>
          <p className="note">
            Invitations you are the sender for go out from <strong>{session.data.phone_number}</strong>.
          </p>
          <Button variant="danger" onClick={() => setConfirming(true)}>
            Disconnect
          </Button>
        </>
      )}

      {session.data && !session.data.connected && (
        <form className="form" onSubmit={handleSubmit} noValidate>
          <p className="note">
            In WaSender, connect your number by scanning its QR code, then paste that session&apos;s API key here. It is
            stored encrypted and never shown again.
          </p>
          {connect.isError && !hasFieldErrors && <Alert>{errorMessage(error)}</Alert>}
          <TextField
            label="Your WhatsApp number"
            name="phone_number"
            type="tel"
            autoComplete="off"
            placeholder="+447700900123"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={fieldError('phone_number')}
          />
          <TextField
            label="WaSender session API key"
            name="api_key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            error={fieldError('api_key')}
          />
          <div className="form__actions">
            <Button
              type="submit"
              variant="primary"
              loading={connect.isPending}
              disabled={!phone.trim() || !apiKey.trim()}
            >
              Connect
            </Button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={confirming}
        title="Disconnect your number?"
        confirmLabel="Disconnect"
        pending={disconnect.isPending}
        onConfirm={() => disconnect.mutate()}
        onClose={() => setConfirming(false)}
      >
        <p>Your key is erased from the server. Queued messages from your number will fail until you connect again.</p>
      </ConfirmDialog>
    </section>
  )
}
