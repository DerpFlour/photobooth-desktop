import { BrowserWindow, dialog } from 'electron'
import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { getSession, sessionsDir, updateSession } from './storage'

// Payment bookkeeping for a saved session: the "paid" tick and the reference
// picture (for example a screenshot of the payment).

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
const EXTS = ['png', 'jpg', 'jpeg', 'webp']
const MAX_MB = 15

export function setPaid(id: string, paid: boolean): SessionRecord | null {
  return updateSession(id, { paid: paid || undefined, paidAt: paid ? Date.now() : undefined })
}

// Removes any old reference picture in the session's folder.
function clearReferenceFiles(id: string): void {
  const dir = join(sessionsDir(), id)
  try {
    for (const f of readdirSync(dir)) if (/^payment-ref\./i.test(f)) rmSync(join(dir, f), { force: true })
  } catch {
    /* the folder may not exist */
  }
}

export async function attachReference(
  win: BrowserWindow | null,
  id: string
): Promise<{ record: SessionRecord | null; error?: string }> {
  if (!ID_PATTERN.test(id) || !getSession(id)) return { record: null, error: 'That session could not be found.' }
  const options: Electron.OpenDialogOptions = {
    title: 'Choose the reference picture (for example a screenshot of the payment)',
    properties: ['openFile'],
    filters: [{ name: 'Pictures', extensions: EXTS }]
  }
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (result.canceled || !result.filePaths[0]) return { record: getSession(id) ?? null }

  const source = result.filePaths[0]
  const ext = extname(source).slice(1).toLowerCase()
  if (!EXTS.includes(ext)) return { record: getSession(id) ?? null, error: 'Please choose a PNG, JPG or WEBP picture.' }
  if (statSync(source).size > MAX_MB * 1024 * 1024) return { record: getSession(id) ?? null, error: `That picture is too big (the limit is ${MAX_MB} MB).` }

  mkdirSync(join(sessionsDir(), id), { recursive: true })
  clearReferenceFiles(id)
  copyFileSync(source, join(sessionsDir(), id, `payment-ref.${ext}`))
  return { record: updateSession(id, { paymentRef: `sessions/${id}/payment-ref.${ext}` }) }
}

export function removeReference(id: string): SessionRecord | null {
  if (!ID_PATTERN.test(id)) return null
  clearReferenceFiles(id)
  return updateSession(id, { paymentRef: undefined })
}