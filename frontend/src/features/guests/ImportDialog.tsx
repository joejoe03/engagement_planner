import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { isApiError } from '@/api/errors'
import { importGuests } from '@/api/guests'
import { queryKeys } from '@/api/queryKeys'
import { Alert, Button, Dialog } from '@/components/ui'

const MAX_SHOWN_ERRORS = 50
const MAX_FILE_BYTES = 1_000_000 // same limit as the server; saves a pointless upload

interface ImportDialogProps {
  eventId: string
  open: boolean
  onClose: () => void
}

export function ImportDialog({ eventId, open, onClose }: ImportDialogProps) {
  return (
    <Dialog open={open} title="Import guests from CSV" onClose={onClose} wide>
      <ImportBody eventId={eventId} onClose={onClose} />
    </Dialog>
  )
}

function ImportBody({ eventId, onClose }: { eventId: string; onClose: () => void }) {
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [fileProblem, setFileProblem] = useState<string>()

  const check = useMutation({ mutationFn: (f: File) => importGuests(eventId, f, true) })
  const run = useMutation({
    mutationFn: (f: File) => importGuests(eventId, f, false),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.guests(eventId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.households(eventId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.categories(eventId) }),
      ])
    },
  })

  function choose(selected: File | undefined) {
    check.reset()
    run.reset()
    setFileProblem(undefined)
    if (selected && selected.size > MAX_FILE_BYTES) {
      setFile(null)
      setFileProblem('The file is too large (limit 1 MB).')
      return
    }
    setFile(selected ?? null)
    if (selected) check.mutate(selected) // validate straight away, nothing is saved
  }

  const failure = check.error ?? run.error
  const rowErrors = isApiError(failure) ? failure.rowErrors : []
  const fileError = isApiError(failure) ? failure.fieldError('file') : undefined
  const done = run.isSuccess
  const ready = check.isSuccess && !run.isSuccess

  return (
    <>
      {!done && (
        <>
          <p>
            Choose a CSV file with the columns <strong>name, phone, age, affiliation, category, household</strong>. Only
            name and phone are required. Categories and households that do not exist yet are created for you.
          </p>
          <input
            ref={input}
            className="file-input"
            type="file"
            accept=".csv,text/csv"
            aria-label="CSV file"
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </>
      )}

      {fileProblem && <Alert>{fileProblem}</Alert>}
      {check.isPending && <Alert variant="info">Checking the file…</Alert>}
      {fileError && <Alert>{fileError}</Alert>}
      {failure && !fileError && rowErrors.length === 0 && <Alert>{failure.message}</Alert>}

      {rowErrors.length > 0 && (
        <>
          <Alert>{failure?.message}</Alert>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Row</th>
                  <th scope="col">Column</th>
                  <th scope="col">Problem</th>
                </tr>
              </thead>
              <tbody>
                {rowErrors.slice(0, MAX_SHOWN_ERRORS).map((problem, index) => (
                  <tr key={`${problem.row}-${problem.field}-${index}`}>
                    <td>{problem.row}</td>
                    <td>{problem.field}</td>
                    <td>{problem.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rowErrors.length > MAX_SHOWN_ERRORS && <p>…and {rowErrors.length - MAX_SHOWN_ERRORS} more.</p>}
        </>
      )}

      {ready && (
        <Alert variant="success">
          The file is valid: {check.data.created} guest{check.data.created === 1 ? '' : 's'} will be added.
        </Alert>
      )}
      {done && (
        <Alert variant="success">
          Imported {run.data.created} guest{run.data.created === 1 ? '' : 's'}.
        </Alert>
      )}

      <div className="form__actions">
        {!done && (
          <Button variant="primary" disabled={!ready || !file} loading={run.isPending} onClick={() => file && run.mutate(file)}>
            Import {ready ? check.data.created : ''} guests
          </Button>
        )}
        <Button onClick={onClose} disabled={run.isPending}>
          {done ? 'Close' : 'Cancel'}
        </Button>
      </div>
    </>
  )
}
