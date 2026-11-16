import { useCallback, useEffect, useState } from 'react'
import { Button } from '../components/Button'
import { Confirm } from '../components/Confirm'
import { getEnabledLayouts } from '../config/layouts'
import { getTemplatesForLayout } from '../config/templates'
import { paperOf } from '../render/sheet'
import { useSettings } from '../state/settings'

type Status = 'running' | 'ok' | 'warn' | 'bad'
type Row = { id: string; label: string; status: Status; detail: string }

const MB = 1024 * 1024
const gb = (bytes: number): string => `${(bytes / 1024 ** 3).toFixed(1)} GB`
const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e))
const SYMBOL: Record<Status, string> = { running: '…', ok: '✓', warn: '!', bad: '✕' }

// Briefly opens the camera, so we know it really works.
async function checkCamera(deviceId: string): Promise<{ status: Status; detail: string }> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: deviceId ? { deviceId: { exact: deviceId } } : true
    })
    const track = stream.getVideoTracks()[0]
    const s = track?.getSettings()
    const name = track?.label || 'The camera'
    stream.getTracks().forEach((t) => t.stop())
    return { status: 'ok', detail: `${name} works${s?.width ? ` (${s.width}×${s.height})` : ''}.` }
  } catch (e) {
    const name = e instanceof DOMException ? e.name : ''
    const detail =
      name === 'NotAllowedError'
        ? 'Camera access is blocked. In Windows open Settings > Privacy & security > Camera and allow desktop apps.'
        : name === 'NotReadableError'
          ? 'The camera is being used by another program. Close Zoom, Teams, or the Camera app.'
          : name === 'NotFoundError'
            ? 'No camera was found. Check that it is plugged in, then choose it in Settings > Camera setup.'
            : `The camera did not start (${reason(e)}).`
    return { status: 'bad', detail }
  }
}

export function AdminCheck(): React.JSX.Element {
  const { settings } = useSettings()
  const [rows, setRows] = useState<Row[]>([])
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [confirm, setConfirm] = useState<null | 'restart' | 'exit'>(null)

  const run = useCallback(async (): Promise<void> => {
    setBusy(true)
    setRows([])
    const put = (id: string, label: string, status: Status, detail: string): void =>
      setRows((prev) => {
        const row: Row = { id, label, status, detail }
        return prev.some((r) => r.id === id) ? prev.map((r) => (r.id === id ? row : r)) : [...prev, row]
      })

    // 1. Screens
    put('screens', 'Screens', 'running', 'Checking…')
    try {
      const i = await window.api.appInfo()
      setInfo(i)
      const here = i.displays.find((d) => d.current)
      const size = here ? `${here.width}×${here.height}` : 'unknown size'
      if (i.displays.length < 2) {
        put('screens', 'Screens', 'warn', `Only one screen found (${size}). To use the tablet: switch Samsung Second Screen to Extend, then press Ctrl+Shift+M to move the booth onto it.`)
      } else {
        put('screens', 'Screens', 'ok', `${i.displays.length} screens found. The booth is on ${here?.label ?? 'one of them'} (${size}${i.fullscreen ? ', fullscreen' : ', not fullscreen: press F11'}).`)
      }
    } catch (e) {
      put('screens', 'Screens', 'bad', reason(e))
    }

    // 2. Camera
    put('camera', 'Camera', 'running', 'Opening the camera…')
    const cam = await checkCamera(settings.cameraDeviceId)
    put('camera', 'Camera', cam.status, cam.detail)

    // 3. Printer
    if (!settings.printEnabled) {
      put('printer', 'Printer', 'warn', 'Printing is switched off, so guests have no Print button.')
    } else {
      put('printer', 'Printer', 'running', 'Looking for printers…')
      try {
        const list = await window.api.listPrinters()
        const paper = paperOf(settings.printPaper).label
        if (list.length === 0) {
          put('printer', 'Printer', 'bad', 'No printer is installed on this computer. Install the printer in Windows first.')
        } else if (settings.printerName && !list.some((p) => p.name === settings.printerName)) {
          put('printer', 'Printer', 'bad', `The chosen printer "${settings.printerName}" is not available. Switch it on and connect it, or choose another in Settings > Printing.`)
        } else {
          const p = settings.printerName ? list.find((x) => x.name === settings.printerName) : (list.find((x) => x.isDefault) ?? list[0])
          put('printer', 'Printer', 'ok', `${p?.displayName ?? 'The printer'} will be used (paper: ${paper}). Press "Print test page" in Settings to be sure.`)
        }
      } catch (e) {
        put('printer', 'Printer', 'bad', reason(e))
      }
    }

    // 4. Internet and uploads
    if (!settings.cloudEnabled) {
      put('internet', 'Online sharing', 'warn', 'Online sharing is off, so guests get no QR code.')
    } else {
      put('internet', 'Online sharing', 'running', 'Testing the connection…')
      try {
        const test = await window.api.cloudTest()
        const queue = await window.api.cloudQueue()
        if (!test.ok) put('internet', 'Online sharing', 'bad', test.message)
        else if (queue.failed > 0) put('internet', 'Online sharing', 'warn', `Connected, but ${queue.failed} upload(s) failed earlier and ${queue.waiting} are waiting. They retry by themselves (or press Retry now in Settings).`)
        else put('internet', 'Online sharing', 'ok', `${test.message} ${queue.waiting} upload(s) waiting.`)
      } catch (e) {
        put('internet', 'Online sharing', 'bad', reason(e))
      }
    }

    // 5. Storage
    put('storage', 'Storage', 'running', 'Checking…')
    try {
      const s = await window.api.storageSummary()
      const free = s.freeBytes / MB
      const text = `${gb(s.freeBytes)} free, ${s.sessionCount} sessions saved.`
      if (free < settings.minFreeSpaceMB) put('storage', 'Storage', 'bad', `Almost full: ${text} Guests can't start sessions below ${settings.minFreeSpaceMB} MB.`)
      else if (free < settings.minFreeSpaceMB * 2) put('storage', 'Storage', 'warn', `Getting low: ${text}`)
      else put('storage', 'Storage', 'ok', text)
    } catch (e) {
      put('storage', 'Storage', 'bad', reason(e))
    }

    // 6. Layouts and frames
    const layouts = getEnabledLayouts()
    const stuck = layouts.find((l) => getTemplatesForLayout(l.id).length === 0)
    if (layouts.length === 0) put('content', 'Layouts and frames', 'bad', 'No layout is switched on. Turn one on in Content.')
    else if (stuck) put('content', 'Layouts and frames', 'bad', `The layout "${stuck.name}" has no frame switched on. Turn one on in Content.`)
    else put('content', 'Layouts and frames', 'ok', `${layouts.length} layout(s) on, each with at least one frame.`)

    // 7. Security
    if (settings.adminPin === '1234') put('pin', 'Admin PIN', 'warn', 'The PIN is still the default (1234). Change it in Settings > Security.')
    else put('pin', 'Admin PIN', 'ok', 'The PIN has been changed.')

    // 8. This computer
    const notes: string[] = []
    if (!settings.keepAwake) notes.push('Keep-awake is off: Windows may sleep or dim the screen.')
    if (settings.kioskLock) notes.push('Event lock is ON (installed app): shortcuts and the close button are disabled.')
    put('computer', 'This computer', notes.length && !settings.keepAwake ? 'warn' : 'ok', notes.join(' ') || 'Keep-awake is on.')

    setBusy(false)
  }, [settings])

  useEffect(() => {
    void run()
  }, [run])

  const problems = rows.filter((r) => r.status === 'bad').length
  const warnings = rows.filter((r) => r.status === 'warn').length
  const finished = !busy && rows.length > 0

  return (
    <div>
      <div className="check-top">
        {finished && (
          <div className={`check-summary ${problems ? 'bad' : warnings ? 'attn' : 'ok'}`}>
            {problems
              ? `${problems} thing${problems === 1 ? '' : 's'} must be fixed`
              : warnings
                ? `Almost ready: ${warnings} thing${warnings === 1 ? '' : 's'} to look at`
                : 'Ready for the event ✓'}
          </div>
        )}
        <Button label={busy ? 'Checking…' : 'Run all checks'} disabled={busy} onClick={run} />
      </div>

      <div className="check-list">
        {rows.map((r) => (
          <div key={r.id} className={`check-row ${r.status}`}>
            <div className="check-dot">{SYMBOL[r.status]}</div>
            <div>
              <div className="check-label">{r.label}</div>
              <div className="check-detail">{r.detail}</div>
            </div>
          </div>
        ))}
      </div>

      <h2 className="group-title">Booth program</h2>
      {info && (
        <div className="info-lines">
          Version {info.version} · {info.packaged ? 'installed app' : 'development mode (npm run dev)'}
          {info.packaged ? ` · starts with Windows: ${info.autoStartActive ? 'yes' : 'no'}` : ''}
          <br />
          Data folder: {info.dataPath}
          <br />
          Log folder: {info.logsPath}
        </div>
      )}
      <div className="admin-actions">
        <button className="chip" onClick={() => window.api.appOpenFolder('logs')}>Open logs folder</button>
        <button className="chip" onClick={() => window.api.appOpenFolder('data')}>Open data folder</button>
        <button
          className="chip"
          onClick={async () => {
            setNote('Choose a folder…')
            try {
              setNote((await window.api.appExportSessions()).message)
            } catch (e) {
              setNote(reason(e))
            }
          }}
        >
          Copy all photos to a USB stick…
        </button>
        <button className="chip" onClick={() => setConfirm('restart')}>Restart booth</button>
        <button className="chip danger" onClick={() => setConfirm('exit')}>Exit booth</button>
      </div>
      {note && <div className="notice">{note}</div>}

      {confirm && (
        <Confirm
          title={confirm === 'exit' ? 'Exit the booth?' : 'Restart the booth?'}
          message={
            confirm === 'exit'
              ? 'The booth program will close. Guests will see the Windows desktop until you start it again.'
              : 'The booth will close and open again (this takes a few seconds). Anything a guest is doing is lost.'
          }
          yesLabel={confirm === 'exit' ? 'Exit' : 'Restart'}
          danger={confirm === 'exit'}
          onNo={() => setConfirm(null)}
          onYes={() => {
            const which = confirm
            setConfirm(null)
            if (which === 'exit') void window.api.appExit()
            else void window.api.appRestart()
          }}
        />
      )}
    </div>
  )
}