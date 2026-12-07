import { BrowserWindow, dialog, nativeImage, shell } from 'electron'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addSessions, allSessions, sessionsDir } from './storage'

// Moving saved sessions between computers.
//   Export: copies every session (all its files) plus a list into a new folder.
//   Import: reads such a folder (or a plain copy of a "sessions" folder) and adds
//           the sessions to this computer, without touching the ones already here.

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
const LIST_NAME = 'sessions.json'

async function pickFolder(win: BrowserWindow | null, title: string): Promise<string | null> {
  const options: Electron.OpenDialogOptions = { title, properties: ['openDirectory', 'createDirectory'] }
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  return result.canceled || !result.filePaths[0] ? null : result.filePaths[0]
}

export async function exportForTransfer(win: BrowserWindow | null): Promise<{ ok: boolean; message: string }> {
  const chosen = await pickFolder(win, 'Choose where to put the sessions (for example a USB stick)')
  if (!chosen) return { ok: false, message: 'Cancelled.' }

  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  const target = join(chosen, `Photobooth sessions ${stamp}`)
  const folders = join(target, 'sessions')
  mkdirSync(folders, { recursive: true })

  const exported: SessionRecord[] = []
  for (const r of allSessions()) {
    const from = join(sessionsDir(), r.id)
    if (!existsSync(from)) continue
    cpSync(from, join(folders, r.id), { recursive: true, preserveTimestamps: true })
    const copy: SessionRecord = { ...r }
    delete copy.cloud // online links belong to this computer
    exported.push(copy)
  }
  if (exported.length === 0) return { ok: true, message: 'There are no saved sessions to export yet.' }

  writeFileSync(join(target, LIST_NAME), JSON.stringify(exported))
  await shell.openPath(target)
  return { ok: true, message: `Exported ${exported.length} sessions to "${target}". Copy that whole folder to the other computer, then use "Import sessions" there.` }
}

export async function importFromFolder(win: BrowserWindow | null): Promise<{ ok: boolean; message: string }> {
  const dir = await pickFolder(win, 'Choose the exported folder (or a copy of a "sessions" folder)')
  if (!dir) return { ok: false, message: 'Cancelled.' }

  // The session folders are either inside "sessions" or directly in the chosen folder.
  const inner = join(dir, 'sessions')
  const root = existsSync(inner) && statSync(inner).isDirectory() ? inner : dir

  // The list that came with the export (dates, layout names). Optional.
  const known = new Map<string, SessionRecord>()
  for (const file of [join(dir, LIST_NAME), join(root, LIST_NAME)]) {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8'))
      if (Array.isArray(raw)) for (const r of raw) if (r && typeof r.id === 'string') known.set(r.id, r)
    } catch {
      /* no list there: fine */
    }
  }

  const have = new Set(allSessions().map((r) => r.id))
  const added: SessionRecord[] = []
  let skipped = 0
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !ID_PATTERN.test(entry.name)) continue
    const id = entry.name
    const from = join(root, id)
    const stripName = ['strip.jpg', 'strip.png'].find((n) => existsSync(join(from, n)))
    if (!stripName || have.has(id)) {
      skipped++
      continue
    }
    const to = join(sessionsDir(), id)
    try {
      cpSync(from, to, { recursive: true, preserveTimestamps: true })
    } catch (e) {
      console.warn('[import] could not copy', id, e)
      skipped++
      continue
    }
    const files = readdirSync(to)
    const bytes = files.reduce((sum, n) => sum + statSync(join(to, n)).size, 0)
    const photos = files.filter((n) => /^photo-\d+\.jpg$/.test(n)).length
    const size = nativeImage.createFromPath(join(to, stripName)).getSize()
    const m = known.get(id)
    added.push({
      id,
      createdAt: typeof m?.createdAt === 'number' ? m.createdAt : statSync(join(to, stripName)).mtimeMs,
      layoutId: typeof m?.layoutId === 'string' ? m.layoutId : '',
      templateId: typeof m?.templateId === 'string' ? m.templateId : '',
      stripPath: `sessions/${id}/${stripName}`,
      thumbPath: `sessions/${id}/${files.includes('thumb.jpg') ? 'thumb.jpg' : stripName}`,
      gifPath: files.includes('clip.gif') ? `sessions/${id}/clip.gif` : undefined,
      width: size.width || m?.width || 0,
      height: size.height || m?.height || 0,
      bytes,
      photoCount: typeof m?.photoCount === 'number' ? m.photoCount : photos,
      originalsKept: photos > 0
    })
  }
  if (added.length > 0) addSessions(added)
  const extra = skipped > 0 ? ` (${skipped} skipped: already here, or not a session folder)` : ''
  return { ok: true, message: added.length > 0 ? `Imported ${added.length} sessions${extra}.` : `Nothing new to import${extra}.` }
}