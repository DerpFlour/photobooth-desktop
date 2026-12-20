import { app, BrowserWindow, ipcMain, Menu, net, protocol, screen, session, shell } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  deleteRemote,
  deleteRemotes,
  kickQueue,
  normalizeBase,
  queueSummary,
  retryNow,
  shareSession,
  startCloudQueue,
  testConnection
} from './cloud'
import { getContent, loadContent, pickPng, saveGuide, setContent, storeFrame } from './content'
import { hookConsole, writeLog } from './log'
import { listPrinters, printSheet } from './print'
import { getSettings, loadSettings, updateSettings } from './settings'
import {
  cloudTokens,
  deleteAllSessions,
  deleteSession,
  ensureStorage,
  getSession,
  listSessions,
  loadSessions,
  pruneStorage,
  reconcileStorage,
  removeClip,
  resolveSessionFile,
  saveSession,
  sessionsDir,
  storageSummary
} from './storage'
import { appInfo, applyRuntimeSettings, exportSessions, openFolder } from './system'
import { listFonts } from './fonts'
import { pickMedia, removeMedia } from './media'
import { attachReference, removeReference, setPaid } from './payment'
import { exportForTransfer, importFromFolder } from './transfer'

// The installed app and "npm run dev" use the SAME data folder, so your photos,
// settings and frames are there whichever way you start the booth.
app.setPath('userData', join(app.getPath('appData'), 'photobooth-desktop'))

hookConsole() // warnings and errors also go to the log file
process.on('uncaughtException', (e) => writeLog('FATAL', e.stack ?? e.message))
process.on('unhandledRejection', (reason) =>
  writeLog('ERROR', `Unhandled promise: ${reason instanceof Error ? (reason.stack ?? reason.message) : String(reason)}`)
)

// Saved photos are shown through our own address: pbfile://local/sessions/...
// (This must be declared before the app is ready.)
protocol.registerSchemesAsPrivileged([
  { scheme: 'pbfile', privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

let win: BrowserWindow | null = null
let allowQuit = false // the close button is blocked in event mode, except when quitting on purpose
let crashTimes: number[] = []
let unresponsiveTimer: ReturnType<typeof setTimeout> | null = null

// The booth key never leaves this process: screens only see this mask.
const MASK = '********'
const forScreens = (s: AppSettings): AppSettings => ({ ...s, cloudBoothKey: s.cloudBoothKey ? MASK : '' })

// Event mode only applies to the installed app, so you can always quit while developing.
const lockActive = (): boolean => app.isPackaged && getSettings().kioskLock

function createWindow(): void {
  const settings = getSettings()

  // Open on the display we used last time (if it's still connected).
  const display =
    screen.getAllDisplays().find((d) => d.id === settings.displayId) ?? screen.getPrimaryDisplay()

  const preloadJs = join(__dirname, '../preload/index.js')
  const preload = existsSync(preloadJs) ? preloadJs : join(__dirname, '../preload/index.mjs')

  win = new BrowserWindow({
    x: display.bounds.x + 80,
    y: display.bounds.y + 80,
    width: 1280,
    height: 720,
    show: false,
    title: 'Photo Booth',
    backgroundColor: '#F3F8FF',
    autoHideMenuBar: true,
    webPreferences: { preload, sandbox: false, contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' }  })

  win.once('ready-to-show', () => {
    win?.show()
    // A short delay makes Windows pick the right monitor for fullscreen.
    if (settings.fullscreen) setTimeout(() => win?.setFullScreen(true), 150)
  })

  // Event mode: the close button (and Alt+F4) do nothing. Quit from Admin > Check.
  win.on('close', (event) => {
    if (lockActive() && !allowQuit) event.preventDefault()
  })
  // Never block Windows from shutting down or signing out.
  win.on('session-end', () => {
    allowQuit = true
  })

  // Crash recovery: if the screen crashes, bring it back (but not in an endless loop).
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('The booth screen crashed:', details.reason, details.exitCode)
    if (details.reason === 'clean-exit') return
    const now = Date.now()
    crashTimes = crashTimes.filter((t) => now - t < 60_000)
    crashTimes.push(now)
    if (crashTimes.length > 5) {
      console.error('The screen crashed more than 5 times in a minute, so it will not restart again by itself.')
      return
    }
    setTimeout(() => {
      if (win && !win.isDestroyed()) win.webContents.reload()
    }, 1000)
  })
  // If the screen freezes for 20 seconds, restart it.
  win.on('unresponsive', () => {
    console.warn('The booth screen stopped responding.')
    unresponsiveTimer = setTimeout(() => {
      if (win && !win.isDestroyed()) win.webContents.forcefullyCrashRenderer()
    }, 20_000)
  })
  win.on('responsive', () => {
    if (unresponsiveTimer) clearTimeout(unresponsiveTimer)
    unresponsiveTimer = null
  })

  // Guests can't pinch-zoom or open new windows.
  win.webContents.setVisualZoomLevelLimits(1, 1)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  // Print problems to the terminal so they're easy to copy and send to me.
  win.webContents.on('preload-error', (_event, path, error) =>
    console.error('PRELOAD FAILED:', path, error)
  )
  win.webContents.on('did-fail-load', (_event, code, description, url) =>
    console.error('PAGE FAILED TO LOAD:', code, description, url)
  )

  // Keyboard shortcuts for the operator (the laptop's keyboard). Event mode turns them off.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    const key = input.key.toLowerCase()
    const locked = lockActive()
    if (key === 'f11' && !locked) {
      event.preventDefault()
      toggleFullscreen()
    } else if (key === 'm' && input.control && input.shift && !locked) {
      event.preventDefault()
      nextDisplay()
    } else if (key === 'q' && input.control && !locked) {
      event.preventDefault()
      app.quit()
    } else if (key === 'f12' && !app.isPackaged) {
      win?.webContents.toggleDevTools() // developer tools, only while developing
    }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) win.loadURL(devUrl)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

function toggleFullscreen(): boolean {
  if (!win) return false
  const next = !win.isFullScreen()
  win.setFullScreen(next)
  updateSettings({ fullscreen: next })
  return next
}

// Moves the window to the next monitor (e.g. onto the tablet's screen).
function nextDisplay(): void {
  if (!win) return
  const displays = screen.getAllDisplays()
  if (displays.length < 2) return
  const current = screen.getDisplayMatching(win.getBounds())
  const index = displays.findIndex((d) => d.id === current.id)
  const next = displays[(index + 1) % displays.length]

  const wasFullscreen = win.isFullScreen()
  if (wasFullscreen) win.setFullScreen(false)
  win.setBounds({ x: next.bounds.x + 80, y: next.bounds.y + 80, width: 1280, height: 720 })
  if (wasFullscreen) setTimeout(() => win?.setFullScreen(true), 250)
  updateSettings({ displayId: next.id })
}

app.on('before-quit', () => {
  allowQuit = true // a deliberate quit must get past the close-button block
})

// Only one copy of the booth may run at a time.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.photobooth.desktop')
    Menu.setApplicationMenu(null) // no menu bar, and no menu shortcuts like Ctrl+R
    loadSettings()
    loadSessions()
    loadContent()
    try {
      reconcileStorage()
    } catch (e) {
      console.warn('[startup] storage repair failed (continuing)', e)
    }
    pruneStorage().catch((e) => console.warn('[startup] cleanup failed', e))
    startCloudQueue() // uploads anything still waiting, and keeps checking
    applyRuntimeSettings() // keep-awake and start-with-Windows
    writeLog('INFO', `Booth started (version ${app.getVersion()}, ${app.isPackaged ? 'installed' : 'development'})`)

    // Serve saved pictures to the screens, from the sessions and frames folders only.
    protocol.handle('pbfile', (request) => {
      const relative = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, '')
      const full = resolveSessionFile(relative)
      if (!full || !existsSync(full)) {
        console.warn('[pbfile] file not found:', relative)
        return new Response('Not found', { status: 404 })
      }
      return net.fetch(pathToFileURL(full).toString())
    })

    // The app may use the camera and go fullscreen. Nothing else.
    const allowed = (permission: string): boolean => permission === 'media' || permission === 'fullscreen'
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) =>
      callback(allowed(permission))
    )
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed(permission))

    ipcMain.handle('settings:get', () => forScreens(getSettings()))
    ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
      const clean: Partial<AppSettings> = { ...patch }
      if (clean.cloudBoothKey === MASK) delete clean.cloudBoothKey // unchanged
      if (typeof clean.cloudBaseUrl === 'string') clean.cloudBaseUrl = normalizeBase(clean.cloudBaseUrl)
      const next = updateSettings(clean)
      if (clean.fullscreen !== undefined) win?.setFullScreen(next.fullscreen)
      if ('cloudEnabled' in clean || 'cloudBaseUrl' in clean || 'cloudBoothKey' in clean) kickQueue()
      if ('keepAwake' in clean || 'autoStart' in clean) applyRuntimeSettings()
      return forScreens(next)
    })
    ipcMain.handle('window:toggleFullscreen', () => toggleFullscreen())
    ipcMain.handle('window:nextDisplay', () => nextDisplay())
    ipcMain.handle('app:quit', () => app.quit())

    ipcMain.handle('sessions:save', (_e, input: SessionSaveInput) => saveSession(input))
    ipcMain.handle('sessions:list', (_e, limit: number) => listSessions(limit))
    ipcMain.handle('sessions:delete', async (_e, id: string) => {
      const token = getSession(id)?.cloud?.token
      deleteSession(id)
      if (!token) return { remote: 'none' as const }
      return { remote: (await deleteRemote(token)) ? ('deleted' as const) : ('failed' as const) }
    })
    ipcMain.handle('sessions:deleteAll', () => {
      const tokens = cloudTokens()
      deleteAllSessions()
      void deleteRemotes(tokens) // the online copies are deleted in the background
    })
    ipcMain.handle('sessions:removeClip', (_e, id: string) => removeClip(id))
    ipcMain.handle('storage:summary', () => storageSummary())
    ipcMain.handle('storage:prune', () => pruneStorage())
    ipcMain.handle('storage:ensure', () => ensureStorage())
    ipcMain.handle('storage:openFolder', async () => {
      await shell.openPath(sessionsDir())
    })
    ipcMain.handle('storage:showInFolder', (_e, relativePath: string) => {
      const full = resolveSessionFile(relativePath)
      if (full) shell.showItemInFolder(full)
    })

    ipcMain.handle('cloud:share', (_e, id: string) => shareSession(id))
    ipcMain.handle('cloud:status', (_e, id: string) => getSession(id)?.cloud ?? null)
    ipcMain.handle('cloud:test', () => testConnection())
    ipcMain.handle('cloud:queue', () => queueSummary())
    ipcMain.handle('cloud:retry', () => retryNow())

    ipcMain.handle('print:list', () => listPrinters(win))
    ipcMain.handle('print:sheet', (_e, request: PrintRequest) => printSheet(request, win))
    // Lets the screens read a saved picture (used to build print sheets).
    ipcMain.handle('sessions:readFile', (_e, relativePath: string) => {
      const full = resolveSessionFile(relativePath)
      if (!full || !existsSync(full)) throw new Error('That file was not found.')
      return readFileSync(full)
    })
    // Saves a print-ready sheet next to a session's other files and shows it.
    ipcMain.handle('print:saveSheet', (_e, id: string, image: ArrayBuffer) => {
      if (!getSession(id)) throw new Error('That session was not found.')
      const target = join(sessionsDir(), id, 'print-sheet.jpg')
      writeFileSync(target, Buffer.from(image))
      shell.showItemInFolder(target)
    })

    ipcMain.handle('content:get', () => getContent())
    ipcMain.handle('content:set', (_e, content: ContentFile) => setContent(content))
    ipcMain.handle('content:pickPng', () => pickPng(win))
    ipcMain.handle('content:storeFrame', (_e, bytes: ArrayBuffer) => storeFrame(bytes))
    ipcMain.handle('content:saveGuide', (_e, name: string, bytes: ArrayBuffer) => saveGuide(name, bytes))

    // The booth program itself: information, log, restart, exit, photo export.
    ipcMain.handle('app:info', () => appInfo(win))
    ipcMain.handle('app:log', (_e, level: string, message: string) => {
      const tag = level === 'warn' || level === 'error' ? level.toUpperCase() : 'INFO'
      writeLog(`SCREEN ${tag}`, String(message).slice(0, 2000))
    })
    ipcMain.handle('app:openFolder', (_e, kind: 'data' | 'logs') => openFolder(kind === 'logs' ? 'logs' : 'data'))
    ipcMain.handle('app:restart', () => {
      if (!app.isPackaged) {
        win?.webContents.reload() // while developing, just reload the screen
        return
      }
      allowQuit = true
      app.relaunch()
      app.exit(0)
    })
    ipcMain.handle('app:exit', () => {
      allowQuit = true
      app.quit()
    })
    ipcMain.handle('app:exportSessions', () => exportSessions(win))
    ipcMain.handle('sessions:exportAll', () => exportForTransfer(win))
    ipcMain.handle('fonts:list', () => listFonts())
    ipcMain.handle('media:pick', (_e, kind: 'sound' | 'loading' | 'qr' | 'icon', key: string) => pickMedia(win, kind, key))
    ipcMain.handle('media:remove', (_e, file: string) => removeMedia(file))
    ipcMain.handle('sessions:setPaid', (_e, id: string, paid: boolean) => setPaid(id, !!paid))
    ipcMain.handle('sessions:attachRef', (_e, id: string) => attachReference(win, id))
    ipcMain.handle('sessions:removeRef', (_e, id: string) => removeReference(id))
    ipcMain.handle('sessions:import', (_e, uploadOnline: boolean) => importFromFolder(win, !!uploadOnline))

    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => app.quit())
}