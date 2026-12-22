import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../components/Button'
import { Confirm } from '../components/Confirm'
import { Overlay } from '../components/Overlay'
import { PinPad } from '../components/PinPad'
import { ChoiceRow, NumberRow, TextRow, ToggleRow } from '../components/SettingRows'
import { SessionQr, detailBox, hasQr } from '../components/SessionQr'
import { fileUrl } from '../config/assets'
import { getLayoutById } from '../config/layouts'
import { getTemplateById } from '../config/templates'
import { printSession, printTestPage, saveSheetFor } from '../render/printing'
import { PAPERS } from '../render/sheet'
import { HomeEditor } from '../components/HomeEditor'
import { LoadingScreenRows } from '../components/LoadingScreenRows'
import { PaymentRows } from '../components/PaymentRows'
import { SoundRows } from '../components/SoundRows'
import { formatMoney } from '../config/order'
import { ThemeColors } from '../components/ThemeColors'
import { THEMES } from '../theme'
import { AdminCheck } from './AdminCheck'
import { AdminContent } from './AdminContent'
import { useNav } from '../state/nav'
import { useSettings } from '../state/settings'

const MB = 1024 * 1024
const fmt = (bytes: number): string =>
  bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${(bytes / MB).toFixed(1)} MB`

// The wrong-PIN counter lives OUTSIDE the screen, so leaving and re-entering
// the admin does not reset it.
let failedAttempts = 0
let lockedUntil = 0

type Tab = 'sessions' | 'content' | 'storage' | 'check' | 'settings'
type SettingsTab = 'look' | 'home' | 'camera' | 'sound' | 'prices' | 'online' | 'printing' | 'system'
const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: 'look', label: 'Look & text' },
  { id: 'home', label: 'Home screen' },
  { id: 'camera', label: 'Camera & clip' },
  { id: 'sound', label: 'Sound' },
  { id: 'prices', label: 'Copies & prices' },
  { id: 'online', label: 'Online' },
  { id: 'printing', label: 'Printing' },
  { id: 'system', label: 'System' }
]

export function Admin({ initiallyUnlocked }: { initiallyUnlocked: boolean }): React.JSX.Element {
  const [unlocked, setUnlocked] = useState(initiallyUnlocked)
  return unlocked ? <AdminPanel /> : <PinGate onUnlock={() => setUnlocked(true)} />
}

// ---------------------------------------------------------------------------
// PIN screen
// ---------------------------------------------------------------------------
function PinGate({ onUnlock }: { onUnlock: () => void }): React.JSX.Element {
  const nav = useNav()
  const { settings } = useSettings()
  const [message, setMessage] = useState('Enter PIN')

  const check = (pin: string): void => {
    if (Date.now() < lockedUntil) {
      setMessage('Too many tries. Please wait a moment.')
      return
    }
    if (pin === settings.adminPin) {
      failedAttempts = 0
      onUnlock()
      return
    }
    failedAttempts++
    if (failedAttempts >= 5) {
      failedAttempts = 0
      lockedUntil = Date.now() + 30000
      setMessage('Locked for 30 seconds.')
    } else {
      setMessage('Wrong PIN')
    }
  }

  return (
    <div className="screen">
      <PinPad
        length={settings.adminPin.length}
        title="Admin"
        message={message}
        onComplete={check}
        onCancel={() => nav.go({ name: 'home' })}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Admin panel
// ---------------------------------------------------------------------------
function AdminPanel(): React.JSX.Element {
  const nav = useNav()
  const { settings, update } = useSettings()
  const [tab, setTab] = useState<Tab>('sessions')
  const [sessions, setSessions] = useState<SessionRecord[]>([])
  const [summary, setSummary] = useState<StorageSummary | null>(null)
  const [queue, setQueue] = useState<CloudQueue>({ waiting: 0, failed: 0 })
  const [selected, setSelected] = useState<SessionRecord | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [cloudTest, setCloudTest] = useState<CloudTestResult | null>(null)
  const [printers, setPrinters] = useState<PrinterEntry[]>([])
  const [printNote, setPrintNote] = useState('')
  const [printBusy, setPrintBusy] = useState(false)
  const [confirm, setConfirm] = useState<{
    title: string
    message: string
    yesLabel: string
    run: () => Promise<void>
  } | null>(null)
  const [pinStep, setPinStep] = useState<null | 'new' | 'confirm'>(null)
  const [pinFirst, setPinFirst] = useState('')
  const [pinMsg, setPinMsg] = useState('')
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('look')
  const bodyRef = useRef<HTMLDivElement>(null)

  // Every tab (and sub-tab) opens at the top.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 })
  }, [tab, settingsTab])

  const refresh = useCallback(async () => {
    try {
      setSessions(await window.api.listSessions(1000))
      setSummary(await window.api.storageSummary())
      setQueue(await window.api.cloudQueue())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => {
    refresh()
  }, [refresh])
  
  const loadPrinters = useCallback(async () => {
    try {
      setPrinters(await window.api.listPrinters())
    } catch {
      setPrinters([])
    }
  }, [])
  useEffect(() => {
    if (tab === 'settings') loadPrinters()
  }, [tab, loadPrinters])

  const runPrint = async (job: () => Promise<PrintResult>): Promise<void> => {
    setPrintBusy(true)
    setPrintNote('Sending to the printer…')
    const result = await job()
    setPrintBusy(false)
    setPrintNote(result.message)
  }

  const copyLink = async (url: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Link copied.')
    } catch {
      setNotice(url) // couldn't copy: at least show it
    }
  }

  const askDelete = (rec: SessionRecord): void =>
    setConfirm({
      title: 'Delete this session?',
      message: 'The photo strip will be permanently deleted from this computer, and from the online gallery if it was shared.',
      yesLabel: 'Delete',
      run: async () => {
        const result = await window.api.deleteSession(rec.id)
        setSelected(null)
        setNotice(
          result.remote === 'failed'
            ? 'Deleted here. The online copy could not be deleted right now; it will expire by itself.'
            : result.remote === 'deleted'
              ? 'Deleted, including the online copy.'
              : ''
        )
        await refresh()
      }
    })

  const askDeleteAll = (): void =>
    setConfirm({
      title: 'Delete ALL sessions?',
      message: 'Every saved photo strip on this computer will be permanently deleted. Online copies are deleted in the background.',
      yesLabel: 'Delete all',
      run: async () => {
        await window.api.deleteAllSessions()
        await refresh()
      }
    })

  const runCleanup = async (): Promise<void> => {
    const n = await window.api.pruneStorage()
    setNotice(settings.autoPrune ? `Cleanup removed ${n} session(s).` : 'Automatic cleanup is turned off in Settings.')
    await refresh()
  }
  // Move sessions to or from another computer.
  const exportAll = async (): Promise<void> => {
    const r = await window.api.exportAllSessions()
    setNotice(r.message)
  }
  const importSome = async (uploadOnline: boolean): Promise<void> => {
    const r = await window.api.importSessions(uploadOnline)
    setNotice(r.message)
    await refresh()
  }

  // Changing the PIN: enter it twice.
  const onNewPin = (pin: string): void => {
    if (pinStep === 'new') {
      setPinFirst(pin)
      setPinStep('confirm')
      setPinMsg('Enter it again to confirm')
    } else if (pin === pinFirst) {
      update({ adminPin: pin })
      setPinStep(null)
      setNotice('PIN changed. Write it down: there is no way to recover it.')
    } else {
      setPinStep('new')
      setPinMsg("The PINs didn't match. Try again")
    }
  }

  const avg = summary && summary.sessionCount > 0 ? summary.usedBytes / summary.sessionCount : 1.5 * MB
  const roomFor = summary ? Math.max(0, Math.floor((summary.freeBytes - settings.minFreeSpaceMB * MB) / avg)) : 0

  return (
    <div className="screen">
      <div className="admin-head">
        <h1 className="admin-title">Admin</h1>
        <div className="admin-tabs tabs">
          {(['sessions', 'content', 'storage', 'check', 'settings'] as Tab[]).map((t) => (
            <button
              key={t}
              className={`tab ${tab === t ? 'active' : ''}`}
              onClick={() => {
                setTab(t)
                setNotice('')
              }}
            >
              {t === 'sessions' ? 'Sessions' : t === 'content' ? 'Content' : t === 'storage' ? 'Storage' : t === 'check' ? 'Check' : 'Settings'}
            </button>
          ))}
        </div>
        <Button label="Exit" variant="secondary" onClick={() => nav.go({ name: 'home' })} style={{ minWidth: 0, padding: '18px 48px' }} />
      </div>

      <div className="admin-body" ref={bodyRef}>
        {error && <div className="warn">Could not load: {error}</div>}

        {/* ------------- SESSIONS ------------- */}
        {tab === 'sessions' && (
          <>
            <p className="admin-hint">
              {sessions.length} saved session{sessions.length === 1 ? '' : 's'}, newest first. Tap one to open it.
            </p>
            {notice && <div className="notice" style={{ marginTop: 0, marginBottom: 12 }}>{notice}</div>}
            <div className="admin-grid">
              {sessions.map((s) => (
                <button key={s.id} className="session-card" onClick={() => { setPrintNote(''); setSelected(s) }}>
<img src={fileUrl(s.stripPath, s.createdAt)} style={{ aspectRatio: s.width / s.height }} alt="" draggable={false} loading="lazy" decoding="async" />
                  <span>
                    {new Date(s.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    {s.cloud ? (s.cloud.status === 'ready' ? ' · online' : ` · ${s.cloud.status}`) : ''}
                  </span>
                  {s.amount ? <span className={`pay-badge ${s.paid ? 'ok' : 'due'}`}>{s.paid ? 'Paid' : 'Unpaid'}</span> : null}
                </button>
              ))}
            </div>
          </>
        )}

        {/* ------------- STORAGE ------------- */}
        {tab === 'storage' && summary && (
          <div>
            <p className="stat">Saved sessions: <b>{summary.sessionCount}</b></p>
            <p className="stat">Used by sessions: <b>{fmt(summary.usedBytes)}</b></p>
            <p className="stat">
              Free on this computer: <b>{fmt(summary.freeBytes)}</b> of {fmt(summary.diskBytes)}
            </p>
            <p className="stat">
              Room for about <b>{roomFor}</b> more sessions (keeping {settings.minFreeSpaceMB} MB free)
            </p>
            <div className="admin-actions">
              <button className="chip" onClick={runCleanup}>Run cleanup now</button>
              <button className="chip" onClick={refresh}>Refresh</button>
              <button className="chip" onClick={() => window.api.openSessionsFolder()}>Open sessions folder</button>
              <button className="chip" onClick={exportAll}>Export sessions</button>
              <button className="chip" onClick={() => importSome(false)}>Import sessions</button>
              <button className="chip" onClick={() => importSome(true)}>Import + upload online</button>
              <button className="chip danger" onClick={askDeleteAll}>Delete all sessions</button>
            </div>
            {notice && <div className="notice">{notice}</div>}
          </div>
        )}

        {/* ------------- CONTENT (layouts and frames) ------------- */}
        {tab === 'content' && <AdminContent />}

        {/* ------------- CHECK (ready check and booth program) ------------- */}
        {tab === 'check' && <AdminCheck />}
        
        {/* ------------- SETTINGS ------------- */}
        {tab === 'settings' && (
          <div>
            {settings.adminPin === '1234' && (
              <div className="warn">The admin PIN is still the default (1234). Please change it under Settings → System → Security.</div>
            )}
            {notice && <div className="notice" style={{ marginTop: 0, marginBottom: 12 }}>{notice}</div>}

            <div className="subtabs">
              {SETTINGS_TABS.map((t) => (
                <button key={t.id} className={`chip ${settingsTab === t.id ? 'on' : ''}`} onClick={() => setSettingsTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </div>

            {settingsTab === 'look' && (
              <>
            <h2 className="group-title">Branding</h2>
            <TextRow label="Booth name" hint="The logo on the home screen" value={settings.brandName} placeholder="Click" onSave={(v) => update({ brandName: v || 'Click' })} />
            <TextRow label="Instructions" hint="The line under the logo" value={settings.brandInstructions} onSave={(v) => update({ brandInstructions: v })} />
            <TextRow label="Main button text" hint="The big button guests press" value={settings.brandButton} placeholder="Take pictures" onSave={(v) => update({ brandButton: v || 'Take pictures' })} />
            <ChoiceRow
              label="Color theme"
              hint="Recolors every screen instantly"
              value={settings.theme}
              options={Object.entries(THEMES).map(([value, t]) => ({ value, label: t.label }))}
              onChange={(v) => update({ theme: v })}
            />
            <ThemeColors />
            <ChoiceRow
              label="Strips on the home screen sides"
              hint="Samples are designed examples. Recent shows guests' latest strips (strip layouts only)."
              value={settings.homeStrips}
              options={[{ value: 'samples', label: 'Samples' }, { value: 'recent', label: 'Recent' }]}
              onChange={(v) => update({ homeStrips: v })}
            />
            <LoadingScreenRows />

              </>
            )}

            {settingsTab === 'camera' && (
              <>
            <h2 className="group-title">Capture</h2>
            <div className="row">
              <div className="row-text">
                <div className="row-label">Camera and quality</div>
                <div className="row-hint">Choose the webcam and its resolution</div>
              </div>
              <button className="chip" onClick={() => nav.go({ name: 'cameraSetup' })}>Open camera setup</button>
            </div>
            <NumberRow label="Countdown" value={settings.countdownSeconds} min={1} max={10} step={1} unit=" s" onChange={(v) => update({ countdownSeconds: v })} />
            <NumberRow label="Show each shot for" value={settings.previewAfterShotMs} min={500} max={5000} step={500} unit=" ms" onChange={(v) => update({ previewAfterShotMs: v })} />
            <ToggleRow label="Live preview is mirrored" hint="Like a mirror / selfie camera" value={settings.mirrorPreview} onChange={(v) => update({ mirrorPreview: v })} />
            <ToggleRow label="Saved photos are mirrored" hint="On = photos look exactly like the preview" value={settings.mirrorPhotos} onChange={(v) => update({ mirrorPhotos: v })} />

            <h2 className="group-title">Behind-the-scenes clip</h2>
            <ToggleRow label="Record the animated strip clip" hint="Automatic for every guest. A red REC badge shows while it records" value={settings.gifEnabled} onChange={(v) => update({ gifEnabled: v })} />
            <NumberRow label="Smoothness" hint="Frames per second. Higher = smoother but a bigger file" value={settings.gifFps} min={5} max={15} step={1} unit=" fps" onChange={(v) => update({ gifFps: v })} />
            <NumberRow label="Clip size (width)" hint="Smaller files load faster on guests' phones" value={settings.gifWidth} min={240} max={480} step={60} unit=" px" onChange={(v) => update({ gifWidth: v })} />
            <NumberRow label="Pause on the finished strip" hint="Shown at the end of each loop" value={settings.gifHoldSeconds} min={0} max={5} step={1} unit=" s" onChange={(v) => update({ gifHoldSeconds: v })} />
            <NumberRow label="Largest clip file" hint="Bigger clips are automatically made smaller so phones download them quickly" value={settings.gifMaxMB} min={2} max={14} step={1} unit=" MB" onChange={(v) => update({ gifMaxMB: v })} />
              
              </>
            )}

            {settingsTab === 'online' && (
              <>
            <h2 className="group-title">Online sharing (QR code)</h2>
            <ToggleRow label="Show a QR code so guests can download their photos" hint="Needs the website address and booth key below" value={settings.cloudEnabled} onChange={(v) => update({ cloudEnabled: v })} />
            <TextRow label="Website address" hint="From Vercel, for example https://photobooth-gallery-lac.vercel.app" value={settings.cloudBaseUrl} placeholder="https://your-site.vercel.app" onSave={(v) => update({ cloudBaseUrl: v })} />
            <TextRow label="Booth key" hint="The BOOTH_API_KEY from Vercel. Kept on this computer and never shown again" value={settings.cloudBoothKey} secret placeholder="paste the key here" onSave={(v) => update({ cloudBoothKey: v })} />
            <NumberRow label="Keep guest links online for" hint="Photos are deleted from the internet after this many days" value={settings.cloudRetentionDays} min={1} max={30} step={1} unit=" days" onChange={(v) => update({ cloudRetentionDays: v })} />
            <div className="row">
              <div className="row-text">
                <div className="row-label">Connection</div>
                <div className="row-hint" style={cloudTest ? { color: cloudTest.ok ? '#2f855a' : '#c53030', fontWeight: 700 } : undefined}>
                  {cloudTest ? cloudTest.message : 'Check that the address and key are right'}
                </div>
              </div>
              <button
                className="chip"
                onClick={async () => {
                  setCloudTest({ ok: false, message: 'Testing…' })
                  setCloudTest(await window.api.cloudTest())
                }}
              >
                Test connection
              </button>
            </div>
            <div className="row">
              <div className="row-text">
                <div className="row-label">Upload queue</div>
                <div className="row-hint">
                  {queue.waiting} waiting · {queue.failed} failed (failed uploads retry by themselves)
                </div>
              </div>
              <button
                className="chip"
                onClick={async () => {
                  await window.api.cloudRetry()
                  await refresh()
                }}
              >
                Retry now
              </button>
            </div>

              </>
            )}

            {settingsTab === 'printing' && (
              <>
            <h2 className="group-title">Printing</h2>
            <ToggleRow label="Guests can print" hint="Shows a Print button on the result screen" value={settings.printEnabled} onChange={(v) => update({ printEnabled: v })} />
            <div className="row">
              <div className="row-text">
                <div className="row-label">Printer</div>
                <div className="row-hint">Pick the printer for guest prints. Any printer installed in Windows appears here.</div>
              </div>
              <button className="chip" onClick={loadPrinters}>Refresh list</button>
            </div>
            <div className="pick-list">
              <button className={`pick ${settings.printerName === '' ? 'selected' : ''}`} onClick={() => update({ printerName: '' })}>
                Windows default printer{printers.find((p) => p.isDefault) ? ` (${printers.find((p) => p.isDefault)?.displayName})` : ''}
              </button>
              {printers.map((p) => (
                <button key={p.name} className={`pick ${settings.printerName === p.name ? 'selected' : ''}`} onClick={() => update({ printerName: p.name })}>
                  {p.displayName}
                  {p.isDefault ? ' · default' : ''}
                </button>
              ))}
              {printers.length === 0 && <div className="warn">No printers found. Install the printer in Windows, then press Refresh list.</div>}
              {settings.printerName !== '' && printers.length > 0 && !printers.some((p) => p.name === settings.printerName) && (
                <div className="warn">The saved printer &quot;{settings.printerName}&quot; isn&apos;t connected right now.</div>
              )}
            </div>
            <ChoiceRow
              label="Paper size"
              hint="4R is 4×6 inch photo paper"
              value={settings.printPaper}
              options={Object.entries(PAPERS).map(([value, p]) => ({ value, label: p.label }))}
              onChange={(v) => update({ printPaper: v })}
            />
            <ToggleRow label="Fill the sheet with copies of the strip" hint="A 2×6 strip prints twice side by side on 4×6 paper; you cut it in half" value={settings.printFillSheet} onChange={(v) => update({ printFillSheet: v })} />
            <NumberRow label="Sheets per press" hint="How many sheets each press of Print prints" value={settings.printCopies} min={1} max={5} step={1} onChange={(v) => update({ printCopies: v })} />
            <NumberRow label="Prints allowed per guest" hint="Times a guest can press Print. 0 = unlimited" value={settings.printMaxPerSession} min={0} max={10} step={1} onChange={(v) => update({ printMaxPerSession: v })} />
            <NumberRow label="Safe margin" hint="0 = edge to edge. Raise it if the printer cuts off the edges" value={settings.printMarginMm} min={0} max={10} step={1} unit=" mm" onChange={(v) => update({ printMarginMm: v })} />
            <ToggleRow label="Use the printer's own paper size" hint="Turn on if prints come out on the wrong paper (set 4×6 as the printer's default in Windows first)" value={settings.printUseDriverPaper} onChange={(v) => update({ printUseDriverPaper: v })} />
            <div className="row">
              <div className="row-text">
                <div className="row-label">Test print</div>
                <div className="row-hint" style={printNote ? { fontWeight: 700, color: 'var(--text)' } : undefined}>
                  {printNote || 'Prints a test page with a border, ruler and cut line'}
                </div>
              </div>
              <button className="chip" disabled={printBusy} onClick={() => runPrint(() => printTestPage(settings))}>
                {printBusy ? 'Printing…' : 'Print test page'}
              </button>
            </div>

            <h2 className="group-title">Export</h2>
            <ChoiceRow label="Picture format" hint="JPEG is smaller; PNG is lossless" value={settings.exportFormat} options={[{ value: 'jpeg', label: 'JPEG' }, { value: 'png', label: 'PNG' }]} onChange={(v) => update({ exportFormat: v })} />
            <NumberRow label="JPEG quality" value={settings.exportQuality} min={70} max={100} step={5} onChange={(v) => update({ exportQuality: v })} />
            <NumberRow label="Resolution multiplier" hint="1 = 300 dpi. 2 doubles the size (frame art gets softer)" value={settings.exportScale} min={1} max={2} step={1} unit="×" onChange={(v) => update({ exportScale: v })} />

              </>
            )}

            {settingsTab === 'system' && (
              <>
            <h2 className="group-title">Kiosk</h2>
            <ToggleRow label="Fullscreen" hint="Also: F11 on the keyboard" value={settings.fullscreen} onChange={(v) => update({ fullscreen: v })} />
            <NumberRow label="Reset to home after" hint="0 = never" value={settings.idleTimeoutSeconds} min={0} max={600} step={15} unit=" s" onChange={(v) => update({ idleTimeoutSeconds: v })} />
            <NumberRow label="Warning countdown" value={settings.idleWarningSeconds} min={5} max={30} step={5} unit=" s" onChange={(v) => update({ idleWarningSeconds: v })} />
            <ToggleRow label="Show the “View recent sessions” button" hint="Guests can look at other guests' strips. Turn off to keep photos private" value={settings.showRecentOnHome} onChange={(v) => update({ showRecentOnHome: v })} />
            <NumberRow label="Sessions shown in the gallery" hint="The newest sessions, up to 12. Guests swipe to see older ones" value={Math.min(12, settings.homeGalleryCount)} min={4} max={12} step={4} onChange={(v) => update({ homeGalleryCount: v })} />

            <h2 className="group-title">Storage</h2>
            <ToggleRow label="Keep original full-size photos" hint="Uses about 20-30 MB per session" value={settings.keepOriginalPhotos} onChange={(v) => update({ keepOriginalPhotos: v })} />
            <ToggleRow label="Automatic cleanup" hint="Deletes the OLDEST sessions when a limit below is reached" value={settings.autoPrune} onChange={(v) => update({ autoPrune: v })} />
            <NumberRow label="Delete sessions older than" hint="0 = keep forever" value={settings.retentionDays} min={0} max={365} step={7} unit=" days" onChange={(v) => update({ retentionDays: v })} />
            <NumberRow label="Maximum sessions kept" value={settings.maxSessions} min={50} max={5000} step={50} onChange={(v) => update({ maxSessions: v })} />
            <NumberRow label="Keep this much space free" value={settings.minFreeSpaceMB} min={100} max={5000} step={100} unit=" MB" onChange={(v) => update({ minFreeSpaceMB: v })} />

            <h2 className="group-title">This computer</h2>
            <ToggleRow label="Keep the screen awake" hint="Stops Windows from sleeping or turning the screen off while the booth is open" value={settings.keepAwake} onChange={(v) => update({ keepAwake: v })} />
            <ToggleRow label="Open the booth when Windows starts" hint="Installed app only. The booth opens by itself after the laptop is switched on" value={settings.autoStart} onChange={(v) => update({ autoStart: v })} />
            <ToggleRow label="Lock the booth (event mode)" hint="Installed app only. Turns off F11, Ctrl+Q, Ctrl+Shift+M and the close button. Quit with Check > Exit booth. Move the booth to the tablet BEFORE turning this on" value={settings.kioskLock} onChange={(v) => update({ kioskLock: v })} />

            <h2 className="group-title">Security</h2>
            <div className="row">
              <div className="row-text">
                <div className="row-label">Admin PIN</div>
                <div className="row-hint">4 digits. Write it down: there is no recovery.</div>
              </div>
              <button
                className="chip"
                onClick={() => {
                  setPinMsg('Enter a new 4-digit PIN')
                  setPinStep('new')
                }}
              >
                Change PIN
              </button>
            </div>
              </>
            )}

            {settingsTab === 'prices' && (
              <>
                <h2 className="group-title">Copies &amp; magnets</h2>
                <ToggleRow label="Ask guests for copies and magnets" hint="Adds the &quot;How many copies?&quot; screen after the layout. Switch off to skip it" value={settings.askCopies} onChange={(v) => update({ askCopies: v })} />
                <TextRow label="Currency symbol" value={settings.currencySymbol} placeholder="₱" onSave={(v) => update({ currencySymbol: v || '₱' })} />
                <NumberRow label="Most prints a guest can order" hint="A strip layout gives 2 strips per print" value={settings.maxSheets} min={1} max={20} step={1} onChange={(v) => update({ maxSheets: v })} />
                <h2 className="group-title">Prices</h2>
                <div className="row-hint" style={{ marginBottom: 10, fontSize: 24 }}>
                  The price of the first print is set per layout: Content → Layouts → Edit → Price label tab → &quot;Price amount&quot;.
                </div>
                <NumberRow label="Each extra print" hint="Shown on the copies screen as Copies (+price additional)" value={settings.extraPrintPrice} min={0} max={5000} step={5} onChange={(v) => update({ extraPrintPrice: v })} />
                <ToggleRow label="Offer a magnet" value={settings.magnetEnabled} onChange={(v) => update({ magnetEnabled: v })} />
                <NumberRow label="Magnet add-on (per print)" hint="Each print that gets a magnet. A strip print makes 2 magnet strips" value={settings.magnetPrice} min={0} max={5000} step={5} onChange={(v) => update({ magnetPrice: v })} />
                <PaymentRows />
              </>
            )}

            {settingsTab === 'home' && <HomeEditor />}
            {settingsTab === 'sound' && (
              <>
                <h2 className="group-title">Sound effects</h2>
                <ToggleRow label="Play sounds" hint="Switch off to keep the booth silent" value={settings.soundEnabled} onChange={(v) => update({ soundEnabled: v })} />
                <NumberRow label="Volume" value={settings.soundVolume} min={0} max={100} step={10} unit=" %" onChange={(v) => update({ soundVolume: v })} />
                <h2 className="group-title">Sounds</h2>
                <div className="row-hint" style={{ marginBottom: 10, fontSize: 24 }}>
                  Every sound has a built-in version. Press Test to hear it, choose your own MP3, WAV or OGG file (up to 8 MB), or switch one off.
                </div>
                <SoundRows />
              </>
            )}
          </div>
        )}
      </div>

      {/* ------------- Session detail (covers the whole window) ------------- */}
      {selected && (
        <Overlay>
          <div className="detail-row">
            {(() => {
              const box = detailBox(selected, hasQr(selected, settings.cloudEnabled))
              return (
                <>
                  <img src={fileUrl(selected.stripPath, selected.createdAt)} style={box} alt="" />
                  {selected.gifPath && <img src={fileUrl(selected.gifPath, selected.createdAt)} style={box} alt="clip" />}
                </>
              )
            })()}
            <SessionQr record={selected} size={240} />
          </div>
          <div className="modal-text">
            {new Date(selected.createdAt).toLocaleString()} · {getLayoutById(selected.layoutId)?.name ?? selected.layoutId} ·{' '}
            {getTemplateById(selected.templateId)?.name ?? selected.templateId}
            <br />
            {selected.width}×{selected.height}px · {fmt(selected.bytes)}
            {selected.gifPath ? ' · with clip' : ''}
            {selected.originalsKept ? ' (originals kept)' : ''}
            {selected.copies !== undefined ? ` · ${selected.copies} ${selected.copies === 1 ? 'copy' : 'copies'}` : ''}
            {selected.magnets ? ` · ${selected.magnets} ${selected.magnets === 1 ? 'magnet' : 'magnets'}` : ''}
            {selected.amount ? ` · ${formatMoney(selected.amount, settings.currencySymbol)}` : ''}
            {selected.payment ? ` · pays by ${selected.paymentName ?? (selected.payment === 'qr' ? 'QR' : 'cash')}` : ''}
            {selected.amount ? (selected.paid ? ' · PAID' : ' · not paid yet') : ''}
            {selected.cloud ? ` · online: ${selected.cloud.status}` : ''}
            {selected.cloud?.error ? ` (${selected.cloud.error})` : ''}
          </div>
          {selected.paymentRef && (
            <div style={{ display: 'flex', justifyContent: 'center', margin: '4px 0 10px' }}>
              <img src={fileUrl(selected.paymentRef, selected.paidAt ?? selected.createdAt)} alt="Payment reference" style={{ height: 170, borderRadius: 14, border: '4px solid var(--border)' }} />
            </div>
          )}
          {printNote && <div className="modal-text">{printNote}</div>}
          <div className="modal-buttons">
            <Button label="Close" variant="secondary" onClick={() => setSelected(null)} />
            {!!selected.amount && (
              <Button
                label={selected.paid ? 'Mark as not paid' : 'Mark as paid'}
                variant={selected.paid ? 'secondary' : 'primary'}
                onClick={async () => {
                  const rec = await window.api.sessionSetPaid(selected.id, !selected.paid)
                  if (rec) setSelected(rec)
                  await refresh()
                }}
              />
            )}
            <Button
              label={selected.paymentRef ? 'Replace reference picture' : 'Add reference picture'}
              variant="secondary"
              onClick={async () => {
                const res = await window.api.sessionAttachRef(selected.id)
                if (res.error) setPrintNote(res.error)
                if (res.record) setSelected(res.record)
                await refresh()
              }}
            />
            {selected.paymentRef && (
              <Button
                label="Remove reference"
                variant="secondary"
                onClick={async () => {
                  const rec = await window.api.sessionRemoveRef(selected.id)
                  if (rec) setSelected(rec)
                  await refresh()
                }}
              />
            )}
            <Button label="Show file" variant="secondary" onClick={() => window.api.showInFolder(selected.stripPath)} />
            <Button
              label={printBusy ? 'Printing…' : 'Print'}
              variant="secondary"
              disabled={printBusy}
              onClick={() => runPrint(() => printSession(selected, settings))}
            />
            <Button
              label="Save print sheet"
              variant="secondary"
              onClick={async () => {
                try {
                  await saveSheetFor(selected, settings)
                  setPrintNote('Print sheet saved. Its folder is open: print it from any program.')
                } catch (e) {
                  setPrintNote(e instanceof Error ? e.message : String(e))
                }
              }}
            />
            {settings.cloudEnabled && (!selected.cloud || selected.cloud.status === 'failed') && (
              <Button
                label={selected.cloud ? 'Retry upload' : 'Upload online'}
                variant="secondary"
                onClick={async () => {
                  const info = await window.api.cloudShare(selected.id)
                  setSelected({ ...selected, cloud: info ?? undefined })
                  await refresh()
                }}
              />
            )}
            {selected.cloud && (
              <Button
                label="Copy link"
                variant="secondary"
                onClick={() => {
                  if (selected.cloud) copyLink(selected.cloud.url)
                  setSelected(null)
                }}
              />
            )}
            <Button label="Delete" onClick={() => askDelete(selected)} style={{ background: '#e53e3e' }} />
          </div>
        </Overlay>
      )}

      {/* ------------- Change PIN ------------- */}
      {pinStep && (
        <Overlay background="var(--bg)" zIndex={1500}>
          <PinPad key={pinStep} length={4} title="Change PIN" message={pinMsg} onComplete={onNewPin} onCancel={() => setPinStep(null)} />
        </Overlay>
      )}

      {/* ------------- Are you sure? ------------- */}
      {confirm && (
        <Confirm
          title={confirm.title}
          message={confirm.message}
          yesLabel={confirm.yesLabel}
          danger
          onNo={() => setConfirm(null)}
          onYes={async () => {
            const run = confirm.run
            setConfirm(null)
            try {
              await run()
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e))
            }
          }}
        />
      )}
    </div>
  )
}