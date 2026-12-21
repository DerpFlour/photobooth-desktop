import { BrowserWindow, dialog } from 'electron'
import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import { mediaDir } from './storage'

// Sounds and the loading animation the admin picks. They are copied into the
// booth's own media folder, so they keep working if the original is moved.

const KINDS = {
  sound: { title: 'Choose a sound (MP3, WAV or OGG)', name: 'Sounds', exts: ['mp3', 'wav', 'ogg', 'm4a'], maxMB: 8 },
  loading: { title: 'Choose an animated GIF', name: 'Animated GIF', exts: ['gif'], maxMB: 15 },
  qr: { title: 'Choose your payment QR picture', name: 'Pictures', exts: ['png', 'jpg', 'jpeg', 'webp'], maxMB: 10 },
  icon: { title: 'Choose an icon picture', name: 'Pictures', exts: ['png', 'jpg', 'jpeg', 'webp'], maxMB: 5 }
} as const

export async function pickMedia(
  win: BrowserWindow | null,
  kind: 'sound' | 'loading' | 'qr' | 'icon',
  key: string
): Promise<{ file: string | null; error?: string }> {
  const k = KINDS[kind]
  if (!k) return { file: null, error: 'Unknown kind of file.' }
  const safeKey = String(key).replace(/[^a-z0-9]/gi, '').slice(0, 20) || 'x'
  const options: Electron.OpenDialogOptions = {
    title: k.title,
    properties: ['openFile'],
    filters: [{ name: k.name, extensions: [...k.exts] }]
  }
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (result.canceled || !result.filePaths[0]) return { file: null }

  const source = result.filePaths[0]
  const ext = extname(source).slice(1).toLowerCase()
  if (!(k.exts as readonly string[]).includes(ext)) return { file: null, error: `Please choose a ${k.exts.join(', ').toUpperCase()} file.` }
  if (statSync(source).size > k.maxMB * 1024 * 1024) return { file: null, error: `That file is too big (the limit is ${k.maxMB} MB).` }

  mkdirSync(mediaDir(), { recursive: true })
  const name = `${kind}-${safeKey}-${randomBytes(4).toString('hex')}.${ext}`
  copyFileSync(source, join(mediaDir(), name))
  // Only the newest file for each sound is kept. (Other pictures can be shared by several presets, so they stay.)
  if (kind === 'sound') {
    for (const f of readdirSync(mediaDir())) {
      if (f.startsWith(`${kind}-${safeKey}-`) && f !== name) rmSync(join(mediaDir(), f), { force: true })
    }
  }
  return { file: name }
}

export function removeMedia(file: string): void {
  if (/^(sound|loading|qr|icon)-[a-z0-9]{1,20}-[0-9a-f]{8}\.(mp3|wav|ogg|m4a|gif|png|jpe?g|webp)$/i.test(String(file))) {
    rmSync(join(mediaDir(), basename(file)), { force: true })
  }
}