import { useState } from 'react'
import { Button, Dialog } from '@/components/ui'

interface LinkDialogProps {
  guestName: string | null
  url: string
  onClose: () => void
}

/** Shows one guest's personal link so an admin can copy it (for example to send it by hand). */
export function LinkDialog({ guestName, url, onClose }: LinkDialogProps) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setCopied(false) // clipboard blocked: the field is selectable, so it can still be copied by hand
    }
  }

  return (
    <Dialog open={guestName !== null} title={`Link for ${guestName ?? ''}`} onClose={onClose}>
      <div className="form">
        <p>Anyone with this link can answer for this guest, so send it only to them.</p>
        <input
          className="field__control mono"
          aria-label="Personal link"
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
        />
        <div className="form__actions">
          <Button variant="primary" onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          <Button onClick={onClose}>Close</Button>
        </div>
      </div>
    </Dialog>
  )
}
