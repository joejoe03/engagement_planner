import { Component, type ReactNode } from 'react'

interface State {
  failed: boolean
}

/** Last line of defence: show a calm message instead of a blank page or a stack trace. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  // Later: add componentDidCatch here to report to an error-tracking service.
  // Never render error details to the user.

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="auth-page auth-page--center">
        <div className="card">
          <h1>Something went wrong</h1>
          <p className="auth-form__subtitle">Please reload the page. If it keeps happening, contact support.</p>
          <button className="btn btn--primary" type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </main>
    )
  }
}
