import { BrowserWindow, dialog, nativeImage, shell } from 'electron'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { shareSession } from './cloud'
import { addSessions, allSessions, resolveSessionFile, sessionsDir } from './storage'

// Moving saved sessions between computers, and adding sessions by hand.
//   Export: copies every session (all its files) plus a list into a new folder.
//   Import: finds session folders inside the chosen folder, however deep (up to
//           3 levels), and adds them. A session folder is any folder that has a
//           picture called strip.png or strip.jpg (capital letters don't matter).
//           It may also hold clip.gif and photo-1.jpg, photo-2.jpg ...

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
    cpSync(from, join(folders, r.id), {
      recursive: true,
      preserveTimestamps: true,
      filter: (src) => basename(src).toLowerCase() !== 'thumb.jpg' // old small pictures are not needed
    })
    const copy: SessionRecord = { ...r }
    delete copy.cloud // online links belong to this computer
    delete copy.thumbPath
    exported.push(copy)
  }
  if (exported.length === 0) return { ok: true, message: 'There are no saved sessions to export yet.' }

  writeFileSync(join(target, LIST_NAME), JSON.stringify(exported))
  await shell.openPath(target)
  return { ok: true, message: `Exported ${exported.length} sessions to "${target}". Copy that whole folder to the other computer, then use "Import sessions" there.` }
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

type Candidate = {
  dir: string
  name: string
  strip: string // the strip file's real name (any capital letters)
  clip?: string
  photos: { file: string; n: number }[]
}

// Looks for folders that contain strip.png / strip.jpg. Stops at that folder.
function findCandidates(dir: string, depth: number, out: Candidate[]): void {
  let entries: import('node:fs').Dirent[]
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  const files = entries.filter((e) => e.isFile()).map((e) => e.name)
  const strip = files.find((n) => /^strip\.(jpe?g|png)$/i.test(n))
  if (strip) {
    const clip = files.find((n) => /^clip\.gif$/i.test(n)) ?? files.find((n) => /\.gif$/i.test(n))
    const photos: { file: string; n: number }[] = []
    for (const f of files) {
      const m = /^photo-(\d+)\.jpe?g$/i.exec(f)
      if (m) photos.push({ file: f, n: Number(m[1]) })
    }
    out.push({ dir, name: basename(dir), strip, clip, photos })
    return
  }
  if (depth >= 3) return
  for (const e of entries) if (e.isDirectory()) findCandidates(join(dir, e.name), depth + 1, out)
}

// A safe folder name: letters, numbers, - and _ (max 64).
const cleanId = (name: string): string =>
  name.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64)

// Booth session names start with the time they were made (in base 36).
function dateFromId(id: string): number | null {
  const m = /^([0-9a-z]{7,9})-/i.exec(id)
  if (!m) return null
  const t = parseInt(m[1].toLowerCase(), 36)
  return t > 1.5e12 && t < 4.1e12 ? t : null
}

export async function importFromFolder(
  win: BrowserWindow | null,
  uploadOnline: boolean
): Promise<{ ok: boolean; message: string }> {
  const dir = await pickFolder(win, 'Choose the folder with the sessions (or one session folder)')
  if (!dir) return { ok: false, message: 'Cancelled.' }

  const found: Candidate[] = []
  findCandidates(dir, 0, found)
  if (found.length === 0) {
    return {
      ok: false,
      message: `No sessions found in "${dir}". A session folder needs a picture named strip.png or strip.jpg (it can also have clip.gif and photo-1.jpg, photo-2.jpg ...).`
    }
  }

  // The list that came with an export (dates, layout names). Optional.
  const known = new Map<string, SessionRecord>()
  for (const file of [join(dir, LIST_NAME), join(dir, '..', LIST_NAME)]) {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8'))
      if (Array.isArray(raw)) for (const r of raw) if (r && typeof r.id === 'string') known.set(r.id, r)
    } catch {
      /* no list there: fine */
    }
  }

  const byId = new Map(allSessions().map((r) => [r.id, r]))
  // A session counts as "already here" only if its picture is really on disk.
  const isHere = (id: string): boolean => {
    const r = byId.get(id)
    if (!r) return false
    const file = resolveSessionFile(r.stripPath)
    return !!file && existsSync(file)
  }

  const added: SessionRecord[] = []
  const used = new Set<string>()
  let alreadyHere = 0
  let broken = 0
  let restored = 0
  for (const c of found) {
    let id = cleanId(c.name)
    if (!id || used.has(id)) id = `imported-${Date.now().toString(36)}-${used.size}`
    used.add(id)
    if (isHere(id)) {
      alreadyHere++
      continue
    }

    const to = join(sessionsDir(), id)
    try {
      rmSync(to, { recursive: true, force: true })
      mkdirSync(to, { recursive: true })
      const stripExt = /\.png$/i.test(c.strip) ? 'png' : 'jpg'
      const stripName = `strip.${stripExt}`
      copyFileSync(join(c.dir, c.strip), join(to, stripName))
      if (c.clip) copyFileSync(join(c.dir, c.clip), join(to, 'clip.gif'))
      for (const p of c.photos) copyFileSync(join(c.dir, p.file), join(to, `photo-${p.n}.jpg`))

      const size = nativeImage.createFromPath(join(to, stripName)).getSize()
      if (!size.width || !size.height) throw new Error('the strip picture could not be read')

      const files = readdirSync(to)
      const bytes = files.reduce((sum, n) => sum + statSync(join(to, n)).size, 0)
      const m = known.get(c.name) ?? known.get(id)
      if (byId.has(id)) restored++
      added.push({
        id,
        createdAt: typeof m?.createdAt === 'number' ? m.createdAt : (dateFromId(id) ?? statSync(join(to, stripName)).mtimeMs),
        layoutId: typeof m?.layoutId === 'string' ? m.layoutId : '',
        templateId: typeof m?.templateId === 'string' ? m.templateId : '',
        stripPath: `sessions/${id}/${stripName}`,
        gifPath: files.includes('clip.gif') ? `sessions/${id}/clip.gif` : undefined,
        width: size.width,
        height: size.height,
        bytes,
        photoCount: typeof m?.photoCount === 'number' ? m.photoCount : c.photos.length,
        originalsKept: c.photos.length > 0
      })
    } catch (e) {
      console.warn('[import] could not import', c.dir, e)
      rmSync(to, { recursive: true, force: true })
      broken++
    }
  }

  if (added.length > 0) addSessions(added)

  let shared = 0
  if (uploadOnline) for (const r of added) if (shareSession(r.id)) shared++

  const parts = [`Found ${found.length} session ${found.length === 1 ? 'folder' : 'folders'}: imported ${added.length}`]
  if (restored > 0) parts.push(`${restored} of them restored`)
  if (alreadyHere > 0) parts.push(`${alreadyHere} already here`)
  if (broken > 0) parts.push(`${broken} could not be read`)
  let message = parts.join(', ') + '.'
  if (uploadOnline && added.length > 0) {
    message += shared > 0
      ? ` ${shared} sent to the online upload queue (a link older than the retention time is not uploaded).`
      : ' Online upload is not set up, so nothing was uploaded (see Admin → Settings).'
  }
  return { ok: true, message }
}