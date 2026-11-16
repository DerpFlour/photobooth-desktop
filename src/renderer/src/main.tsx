import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

// A long press on a touchscreen acts like a right-click. Block the menu.
window.addEventListener('contextmenu', (e) => e.preventDefault())

// Send any unexpected error to the log file (Admin > Check > Open logs folder).
const report = (message: string): void => {
  try {
    void window.api?.appLog?.('error', message)
  } catch {
    // ignore
  }
}
window.addEventListener('error', (e) => report(`${e.message} (${e.filename}:${e.lineno})`))
window.addEventListener('unhandledrejection', (e) =>
  report(`Unhandled promise: ${e.reason instanceof Error ? (e.reason.stack ?? e.reason.message) : String(e.reason)}`)
)

createRoot(document.getElementById('root') as HTMLElement).render(<App />)