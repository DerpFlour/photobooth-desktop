import { Component, ErrorInfo, ReactNode } from 'react'

type State = { error: Error | null }

// If any screen crashes, show a message, write it to the log, and restart by
// itself shortly (nobody may be standing at the booth).
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }
  private timer: number | undefined

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[screen crashed]', error, info.componentStack)
    try {
      void window.api.appLog('error', `Screen crashed: ${error.stack ?? error.message}`)
    } catch {
      // ignore
    }
    this.timer = window.setTimeout(() => window.location.reload(), 15000)
  }

  componentWillUnmount(): void {
    if (this.timer) window.clearTimeout(this.timer)
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div className="center-msg">
        Something went wrong
        <p>{this.state.error.message}</p>
        <p style={{ fontSize: 24, color: 'var(--muted)' }}>Restarting by itself in a few seconds…</p>
        <button className="btn primary" style={{ marginTop: 16 }} onClick={() => window.location.reload()}>
          Restart now
        </button>
      </div>
    )
  }
}