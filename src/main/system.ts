import { app, BrowserWindow, dialog, powerSaveBlocker, screen, shell } from 'electron'
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { logsDir } from './log'
import { getSettings } from './settings'
import { sessionsDir } from './storage'

let blockerId: number | null = null

// Applies the settings that change how the computer behaves.
export function applyRuntimeSettings(): void {
  const s = getSettings()

  // Keep the screen on and the computer awake while the booth is open.
  if (s.keepAwake && blockerId === null) blockerId = powerSaveBlocker.start('prevent-display-sleep')
  if (!s.keepAwake && blockerId !== null) {
    powerSaveBlocker.stop(blockerId)
    blockerId = null
  }

  // Open at Windows start-up. Only the installed app does this: in "npm run dev"
  // it would register the wrong program.
  if (app.isPackaged) {
    try {
      app.setLoginItemSettings({ openAtLogin: s.autoStart })
    } catch (e) {
      console.warn('Could not change the start-up setting:', e)
    }
  }
}

export function appInfo(win: BrowserWindow | null): AppInfo {
  const current = win && !win.isDestroyed() ? screen.getDisplayMatching(win.getBounds()).id : 0
  const primary = screen.getPrimaryDisplay().id
  return {
    version: app.getVersion(),
    packaged: app.isPackaged,
    dataPath: app.getPath('userData'),
    logsPath: logsDir(),
    autoStartActive: app.isPackaged ? app.getLoginItemSettings().openAtLogin : false,
    fullscreen: win && !win.isDestroyed() ? win.isFullScreen() : false,
    displays: screen.getAllDisplays().map((d) => ({
      id: d.id,
      label: d.label || `Screen ${d.id}`,
      width: d.size.width,
      height: d.size.height,
      scale: d.scaleFactor,
      primary: d.id === primary,
      current: d.id === current
    }))
  }
}

export async function openFolder(kind: 'data' | 'logs'): Promise<void> {
  const dir = kind === 'logs' ? logsDir() : app.getPath('userData')
  mkdirSync(dir, { recursive: true })
  await shell.openPath(dir)
}

// Copies every finished strip and clip into a dated folder (a USB stick, say).
export async function exportSessions(win: BrowserWindow | null): Promise<{ ok: boolean; message: string }> {
  const options: Electron.OpenDialogOptions = {
    title: 'Choose where to copy all the photos (for example a USB stick)',
    properties: ['openDirectory', 'createDirectory']
  }
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (result.canceled || !result.filePaths[0]) return { ok: false, message: 'Cancelled.' }

  const root = sessionsDir()
  if (!existsSync(root)) return { ok: true, message: 'There are no saved sessions to copy yet.' }

  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  const target = join(result.filePaths[0], `Photobooth photos ${stamp}`)
  let sessions = 0
  let files = 0
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const from = join(root, entry.name)
    let copiedHere = false
    for (const name of readdirSync(from)) {
      // Only the finished pictures (not thumbnails or temporary files).
      if (/^(strip\.(jpg|png)|clip\.gif)$/.test(name)) {
        mkdirSync(join(target, entry.name), { recursive: true })
        copyFileSync(join(from, name), join(target, entry.name, name))
        files++
        copiedHere = true
      }
    }
    if (copiedHere) sessions++
  }
  if (files === 0) return { ok: true, message: 'There were no photos to copy.' }
  await shell.openPath(target)
  return { ok: true, message: `Copied ${files} files from ${sessions} sessions to ${target}` }
}