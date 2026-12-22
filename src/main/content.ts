import { app, BrowserWindow, dialog, shell } from 'electron'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { DEFAULT_SETTINGS } from './settings'
import { framesDir } from './storage'

// Layouts that ship with the app (custom templates may point at these).
const BUILT_IN_LAYOUT_IDS = ['strip-4', 'grid-8', 'collage-4r']

const userRoot = (): string => app.getPath('userData')
const contentPath = (): string => join(userRoot(), 'data', 'content.json')
const empty = (): ContentFile => ({
  customLayouts: [],
  customTemplates: [],
  layoutEnabled: {},
  templateEnabled: {},
  templateCategories: {},
  categoryOrder: [],
  layoutOrder: [],
  presets: [{ id: 'default', name: 'Default', data: { layoutStyles: {}, layoutEnabled: {}, layoutOrder: [], templateEnabled: {}, pricesEnabled: false, settings: {} } }],
  activePreset: 'default',
  layoutStyles: {},
  pricesEnabled: false,
  stickersEnabled: true,
  stickerCategories: {},
  stickerCategoryList: [],
  stickerCategoryHidden: []
})

let current: ContentFile = empty()

const num = (v: unknown, lo: number, hi: number, fallback: number): number => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback
}
const text = (v: unknown, max: number, fallback: string): string =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback
const colour = (v: unknown, fallback: string): string =>
  typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback

function flags(v: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  if (v && typeof v === 'object') {
    for (const [key, value] of Object.entries(v)) {
      if (typeof value === 'boolean' && key.length <= 64) out[key] = value
    }
  }
  return out
}

// A tidy list of short, different words (used for the category names).
function strings(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return []
  const cleaned = v
    .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    .map((x) => x.trim().slice(0, maxLen))
  return cleaned.filter((x, i) => cleaned.indexOf(x) === i).slice(0, maxItems)
}

// The settings a preset remembers (only known names; text, numbers or true/false).
const PRESET_KEYS = [
  'brandName', 'brandInstructions', 'brandButton', 'theme', 'themeCustom', 'loadingGif', 'loadingText',
  'extraPrintPrice', 'magnetEnabled', 'magnetPrice', 'paymentQrOptions', 'paymentCashNote', 'paymentCashIcon',
  'homeNameFont', 'homeNameSize', 'homeNameColor', 'homeNameGap', 'homeRule', 'homeInstrFont', 'homeInstrSize', 'homeInstrColor',
  'homeInstrGap', 'homeBtnFont', 'homeBtnSize', 'homeBtnColor', 'homeBtnGap', 'homeGhostFont', 'homeGhostSize', 'homeGhostColor', 'homeOffsetY'
]
function presetSettings(v: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  if (v && typeof v === 'object') {
    for (const key of PRESET_KEYS) {
      const value = (v as Record<string, unknown>)[key]
      const expected = typeof (DEFAULT_SETTINGS as unknown as Record<string, unknown>)[key]
      if (typeof value === expected) out[key] = typeof value === 'string' ? value.slice(0, 8000) : (value as number | boolean)
    }
  }
  return out
}

// id -> a layout's look (box color, price text, photo border).
function layoutStyles(v: unknown): Record<string, LayoutStyle> {
  const out: Record<string, LayoutStyle> = {}
  if (v && typeof v === 'object') {
    for (const [key, value] of Object.entries(v).slice(0, 60)) {
      if (key.length > 64 || !value || typeof value !== 'object') continue
      const s = value as Record<string, unknown>
      const style: LayoutStyle = {}
      if (typeof s.boxColor === 'string') style.boxColor = colour(s.boxColor, '#7da7ea')
      if (typeof s.price === 'string' && s.price.trim()) style.price = s.price.trim().slice(0, 24)
      if (s.amount !== undefined && Number.isFinite(Number(s.amount)) && Number(s.amount) >= 0) style.amount = Math.min(99999, Math.round(Number(s.amount) * 100) / 100)
      if (typeof s.priceColor === 'string') style.priceColor = colour(s.priceColor, '#ffffff')
      if (typeof s.pillColor === 'string') style.pillColor = colour(s.pillColor, '#0f2a5c')
      if (typeof s.frameColor === 'string') style.frameColor = colour(s.frameColor, '#ffffff')
      if (Array.isArray(s.images)) {
        const images: LayoutImage[] = []
        for (const im of s.images.slice(0, 4)) {
          if (!im || typeof im !== 'object') continue
          const o = im as Record<string, unknown>
          if (typeof o.file !== 'string' || !/^frame-[0-9a-f]{12}\.png$/.test(o.file)) continue
          images.push({
            file: o.file,
            x: num(o.x, -50, 150, 50),
            y: num(o.y, -50, 150, 50),
            size: num(o.size, 2, 200, 40),
            rotation: num(o.rotation, -180, 180, 0)
          })
        }
        if (images.length > 0) style.images = images
      }
        const width = num(s.borderWidth, 0, 60, 0)
      if (width > 0) {
        style.borderWidth = width
        style.borderColor = colour(s.borderColor, '#ffffff')
      }
      if (style.boxColor || style.price || style.amount !== undefined || style.borderWidth || style.priceColor || style.pillColor || style.frameColor || style.images) out[key] = style    }
  }
  return out
}

// id -> the categories a sticker is in (a sticker may be in none).
function stickerLists(v: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  if (v && typeof v === 'object') {
    for (const [key, value] of Object.entries(v)) {
      const list = strings(value, 8, 24)
      if (list.length > 0 && key.length <= 64) out[key] = list
    }
  }
  return out
}

// id -> the categories a frame appears under. Also understands the older
// one-category-per-frame setting, so nothing you chose before is lost.
function categoryLists(r: Record<string, unknown>): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  const legacy = r.templateCategory
  if (legacy && typeof legacy === 'object') {
    for (const [key, value] of Object.entries(legacy)) {
      if (typeof value === 'string' && value.trim() && key.length <= 64) out[key] = [value.trim().slice(0, 24)]
    }
  }
  const lists = r.templateCategories
  if (lists && typeof lists === 'object') {
    for (const [key, value] of Object.entries(lists)) {
      const list = strings(value, 8, 24)
      if (list.length > 0 && key.length <= 64) out[key] = list
    }
  }
  return out
}

// Keeps only well-formed entries with sensible numbers. Protects against a
// damaged file and against anything unexpected coming from the screens.
function sanitize(raw: unknown): ContentFile {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>

  const customLayouts: CustomLayout[] = []
  for (const item of (Array.isArray(r.customLayouts) ? r.customLayouts : []).slice(0, 30)) {
    const l = item as Record<string, unknown>
    const id = typeof l.id === 'string' && /^custom-[a-z0-9]{4,16}$/.test(l.id) ? l.id : null
    if (!id || customLayouts.some((x) => x.id === id)) continue
    const margin = num(l.margin, 0, 150, 40)
    customLayouts.push({
      id,
      name: text(l.name, 40, 'New layout'),
      canvasW: num(l.canvasW, 300, 3000, 1200),
      canvasH: num(l.canvasH, 300, 3000, 1800),
      columns: num(l.columns, 1, 4, 1),
      rows: num(l.rows, 1, 6, 3),
      margin,
      // Older layouts had one "gap" for both directions: copy it to both.
      columnGap: num(l.columnGap ?? l.gap, 0, 200, 30),
      rowGap: num(l.rowGap ?? l.gap, 0, 120, 30),
      header: num(l.header ?? l.margin, 0, 300, margin),
      footer: num(l.footer, 0, 300, 110),
      cornerRadius: num(l.cornerRadius, 0, 60, 14),
      labelText: typeof l.labelText === 'string' ? l.labelText.slice(0, 40) : 'click',
      labelFont: typeof l.labelFont === 'string' && /^[\p{L}\p{N} ._&()+-]{1,60}$/u.test(l.labelFont) ? l.labelFont : 'Segoe UI',      labelSize: num(l.labelSize, 12, 240, 44),
      labelBold: typeof l.labelBold === 'boolean' ? l.labelBold : true,
      labelPosition: l.labelPosition === 'top' ? 'top' : 'bottom',
      labelColor: typeof l.labelColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(l.labelColor) ? l.labelColor : undefined
    })
  }

  const known = new Set([...BUILT_IN_LAYOUT_IDS, ...customLayouts.map((l) => l.id)])
  const customTemplates: CustomTemplate[] = []
  for (const item of (Array.isArray(r.customTemplates) ? r.customTemplates : []).slice(0, 100)) {
    const t = item as Record<string, unknown>
    const id = typeof t.id === 'string' && /^frame-[a-z0-9]{4,20}$/.test(t.id) ? t.id : null
    const universal = t.layoutId === 'all' // a color frame for every layout: no picture
    const file = universal ? '' : typeof t.file === 'string' && /^frame-[a-f0-9]{12}\.png$/.test(t.file) ? t.file : null
    const layoutId = universal ? 'all' : typeof t.layoutId === 'string' && known.has(t.layoutId) ? t.layoutId : null
    if (!id || file === null || !layoutId || customTemplates.some((x) => x.id === id)) continue
    if (file && !existsSync(join(framesDir(), file))) continue // the picture file is gone
    customTemplates.push({
      id,
      name: text(t.name, 40, 'My frame'),
      category: text(t.category, 24, 'My frames'),
      layoutId,
      file,
      backgroundColor: colour(t.backgroundColor, '#FFFFFF'),
      slotColor: colour(t.slotColor, '#E8EFF9'),
      textColor: colour(t.textColor, '#0F2A5C'),
      ...(universal
        ? {
            footerText: text(t.footerText, 60, ''),
            ...(num(t.borderWidth, 0, 80, 0) > 0 ? { borderWidth: num(t.borderWidth, 0, 80, 0), borderColor: colour(t.borderColor, '#0F2A5C') } : {})
          }
        : {})
    })
  }

  // Presets (one saved setup per event). The top-level fields below are the one in use.
  const presets: LayoutPreset[] = []
  for (const item of (Array.isArray(r.presets) ? r.presets : []).slice(0, 40)) {
    const p = item as Record<string, unknown>
    const id = typeof p.id === 'string' && /^[a-z0-9]{1,20}$/i.test(p.id) ? p.id : null
    if (!id || presets.some((x) => x.id === id)) continue
    const d = (p.data ?? {}) as Record<string, unknown>
    presets.push({
      id,
      name: text(p.name, 30, 'Preset'),
      data: {
        layoutStyles: layoutStyles(d.layoutStyles),
        layoutEnabled: flags(d.layoutEnabled),
        layoutOrder: strings(d.layoutOrder, 60, 64),
        templateEnabled: flags(d.templateEnabled),
        pricesEnabled: d.pricesEnabled === true,
        settings: presetSettings(d.settings)
      }
    })
  }
  if (presets.length === 0) presets.push({ id: 'default', name: 'Default', data: { layoutStyles: {}, layoutEnabled: {}, layoutOrder: [], templateEnabled: {}, pricesEnabled: false, settings: {} } })
  const activePreset = typeof r.activePreset === 'string' && presets.some((p) => p.id === r.activePreset) ? r.activePreset : presets[0].id

  return {
    customLayouts,
    customTemplates,
    layoutEnabled: flags(r.layoutEnabled),
    templateEnabled: flags(r.templateEnabled),
    templateCategories: categoryLists(r),
    categoryOrder: strings(r.categoryOrder, 40, 24),
    layoutOrder: strings(r.layoutOrder, 60, 64),
    layoutStyles: layoutStyles(r.layoutStyles),
    pricesEnabled: r.pricesEnabled === true,
    presets,
    activePreset,
    stickersEnabled: typeof r.stickersEnabled === 'boolean' ? r.stickersEnabled : true,
    stickerCategories: stickerLists(r.stickerCategories),
    stickerCategoryList: strings(r.stickerCategoryList, 40, 24),
    stickerCategoryHidden: strings(r.stickerCategoryHidden, 40, 24)
  }
}

function persist(): void {
  mkdirSync(dirname(contentPath()), { recursive: true })
  const temp = contentPath() + '.tmp'
  writeFileSync(temp, JSON.stringify(current, null, 2))
  renameSync(temp, contentPath()) // a crash can't leave a half-written file
}

// Deletes frame pictures that no frame or layout uses any more.
function cleanFrames(): void {
  const dir = framesDir()
  if (!existsSync(dir)) return
  const keep = new Set(current.customTemplates.map((t) => t.file))
  // Pictures placed on layouts (logos, titles) are kept too.
  for (const style of Object.values(current.layoutStyles)) for (const im of style.images ?? []) keep.add(im.file)
  for (const p of current.presets) for (const style of Object.values(p.data.layoutStyles)) for (const im of style.images ?? []) keep.add(im.file)
  for (const name of readdirSync(dir)) {
    if (!keep.has(name)) rmSync(join(dir, name), { force: true })
  }
}

export function loadContent(): ContentFile {
  try {
    current = sanitize(JSON.parse(readFileSync(contentPath(), 'utf8')))
  } catch {
    current = empty() // first run, or an unreadable file
  }
  cleanFrames()
  return current
}

export const getContent = (): ContentFile => current

export function setContent(next: ContentFile): ContentFile {
  current = sanitize(next)
  persist()
  cleanFrames()
  return current
}

// The "Choose a frame..." file window. Returns the picture, or null if cancelled.
export async function pickPng(win: BrowserWindow | null): Promise<{ name: string; bytes: Buffer } | null> {
  const options: Electron.OpenDialogOptions = {
    title: 'Choose a frame (a PNG with transparent photo windows)',
    properties: ['openFile'],
    filters: [{ name: 'PNG image', extensions: ['png'] }]
  }
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (result.canceled || !result.filePaths[0]) return null
  const file = result.filePaths[0]
  const bytes = readFileSync(file)
  if (bytes.length > 15 * 1024 * 1024) throw new Error('That file is too big (over 15 MB).')
  return { name: basename(file), bytes }
}

// Stores an imported frame picture and returns its stored file name.
export function storeFrame(bytes: ArrayBuffer): string {
  const data = Buffer.from(bytes)
  const isPng = data.length > 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (!isPng) throw new Error('That file is not a PNG picture.')
  if (data.length > 15 * 1024 * 1024) throw new Error('That file is too big (over 15 MB).')
  mkdirSync(framesDir(), { recursive: true })
  const name = `frame-${randomBytes(6).toString('hex')}.png`
  writeFileSync(join(framesDir(), name), data)
  return name
}

// Saves a "guide" picture (the photo windows, marked) to Documents and shows it.
export function saveGuide(name: string, bytes: ArrayBuffer): string {
  const safe = name.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 60) || 'layout'
  const dir = join(app.getPath('documents'), 'Click frame guides')
  mkdirSync(dir, { recursive: true })
  const target = join(dir, `guide-${safe}.png`)
  writeFileSync(target, Buffer.from(bytes))
  shell.showItemInFolder(target)
  return target
}