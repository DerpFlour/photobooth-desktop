import { getContent } from '../state/content'
import { LayoutConfig, PhotoSlot } from '../types'

export type GridSpec = {
  canvasWidth: number
  canvasHeight: number
  columns: number
  rows: number
  margin: number // left and right edges
  columnGap: number // between photos side by side (the "middle border")
  rowGap: number // between photos above and below each other
  header: number // above the photos
  footer: number // below the photos (room for the name)
}

// Evenly spaced photo slots in a grid. Used by the built-in layouts AND by
// every layout the admin builds.
export function gridSlots(o: GridSpec): PhotoSlot[] {
  const availW = o.canvasWidth - 2 * o.margin - o.columnGap * (o.columns - 1)
  const slotW = Math.max(1, Math.floor(availW / o.columns))
  // Any spare pixels are split between the left and right edges, so the
  // middle cut line stays exactly in the middle.
  const x0 = o.margin + Math.max(0, Math.floor((availW - slotW * o.columns) / 2))
  const availH = o.canvasHeight - o.header - o.footer - o.rowGap * (o.rows - 1)
  const slotH = Math.max(1, Math.floor(availH / o.rows))

  const slots: PhotoSlot[] = []
  for (let r = 0; r < o.rows; r++) {
    for (let c = 0; c < o.columns; c++) {
      slots.push({
        x: x0 + c * (slotW + o.columnGap),
        y: o.header + r * (slotH + o.rowGap),
        width: slotW,
        height: slotH
      })
    }
  }
  return slots
}

// 2x6 inch strip at 300 dpi = 600 x 1800 px, 4 photos stacked.
const strip4Slots = gridSlots({
  canvasWidth: 600, canvasHeight: 1800, columns: 1, rows: 4, margin: 40, columnGap: 30, rowGap: 30, header: 40, footer: 110
})
// 4x6 inch at 300 dpi = 1200 x 1800 px, 8 photos in 2 columns.
const grid8Slots = gridSlots({
  canvasWidth: 1200, canvasHeight: 1800, columns: 2, rows: 4, margin: 40, columnGap: 30, rowGap: 30, header: 40, footer: 110
})

// 4x6 inch LANDSCAPE at 300 dpi = 1800 x 1200 px: one big photo on the left,
// three stacked on the right. Photo 1 is the big one, then 2-3-4 top to bottom.
const collage4Slots: PhotoSlot[] = [
  { x: 95, y: 500, width: 957, height: 637 },
  { x: 1166, y: 60, width: 539, height: 358 },
  { x: 1166, y: 421, width: 539, height: 358 },
  { x: 1166, y: 782, width: 539, height: 358 }
]

// The layouts that ship with the app. They can be switched off, not deleted.
const BUILT_IN: LayoutConfig[] = [
  {
    id: 'strip-4',
    name: '4-Photo Strip',
    description: 'Classic vertical strip',
    photoCount: strip4Slots.length,
    canvas: { width: 600, height: 1800 },
    slots: strip4Slots,
    output: { width: 600, height: 1800 },
    enabled: true
  },
  {
    id: 'grid-8',
    name: '8-Photo Layout',
    description: '2 columns, 4 rows',
    photoCount: grid8Slots.length,
    canvas: { width: 1200, height: 1800 },
    slots: grid8Slots,
    output: { width: 1200, height: 1800 },
    enabled: true
  },
  {
    id: 'collage-4r',
    name: 'Set G',
    description: '4x6 landscape: 1 big photo + 3',
    photoCount: collage4Slots.length,
    canvas: { width: 1800, height: 1200 },
    slots: collage4Slots,
    output: { width: 1800, height: 1200 },
    enabled: true,
    header: 0,
    footer: 0,
    cornerRadius: 10,
    label: { text: '', family: 'Segoe UI', size: 44, bold: true, position: 'bottom' } // no text on simple templates
  }
]

export const isCustomLayoutId = (id: string): boolean => id.startsWith('custom-')

const specOf = (c: CustomLayout): GridSpec => ({
  canvasWidth: c.canvasW, canvasHeight: c.canvasH, columns: c.columns, rows: c.rows,
  margin: c.margin, columnGap: c.columnGap, rowGap: c.rowGap, header: c.header, footer: c.footer
})

export function customToLayout(c: CustomLayout, enabled = true): LayoutConfig {
  const slots = gridSlots(specOf(c))
  return {
    id: c.id,
    name: c.name,
    description: `${slots.length} photos`,
    photoCount: slots.length,
    canvas: { width: c.canvasW, height: c.canvasH },
    slots,
    output: { width: c.canvasW, height: c.canvasH },
    enabled,
    header: c.header,
    footer: c.footer,
    cornerRadius: c.cornerRadius,
    label: { text: c.labelText, family: c.labelFont, size: c.labelSize, bold: c.labelBold, position: c.labelPosition, color: c.labelColor }  }
}

// Returns a plain-words problem if a layout can't work, or null if it's fine.
export function slotProblem(c: CustomLayout): string | null {
  const slots = gridSlots(specOf(c))
  if (slots.length > 12) return 'That is too many photos (the most is 12).'
  const s = slots[0]
  if (s.width < 150 || s.height < 150) {
    return 'The photos would be too small. Use fewer photos, smaller spaces, or a bigger paper size.'
  }
  return null
}

// Built-in + custom layouts, with the admin's on/off switches applied.
// The list is rebuilt only when the content changes, so it stays the same
// object between renders (which keeps the screens calm).
let cachedFor: ContentFile | null = null
let cached: LayoutConfig[] = []

// Adds the admin's look (box color, price, photo border) to a layout.
function withStyle(l: LayoutConfig, content: ContentFile): LayoutConfig {
  const st = content.layoutStyles?.[l.id]
  if (!st) return l
  return { ...l, boxColor: st.boxColor, price: st.price, amount: st.amount, priceColor: st.priceColor, pillColor: st.pillColor, photoBorderWidth: st.borderWidth, photoBorderColor: st.borderColor, images: st.images }}

export function getAllLayouts(): LayoutConfig[] {
  const content = getContent()
  if (cachedFor !== content) {
    const natural = [
      ...BUILT_IN.map((l) => ({ ...l, enabled: content.layoutEnabled[l.id] ?? true })),
      ...content.customLayouts.map((c) => customToLayout(c, content.layoutEnabled[c.id] ?? true))
    ]
    // The admin's order first; any layout it doesn't mention keeps its place at the end.
    const order = content.layoutOrder ?? []
    const rank = (id: string): number => (order.indexOf(id) < 0 ? order.length : order.indexOf(id))
    cached = natural
      .map((l, i) => ({ l, i }))
      .sort((a, b) => rank(a.l.id) - rank(b.l.id) || a.i - b.i)
      .map((x) => withStyle(x.l, content))
    cachedFor = content
  }
  return cached
}

export const getEnabledLayouts = (): LayoutConfig[] => getAllLayouts().filter((l) => l.enabled)

// Finds any layout, even a switched-off one (older sessions may use it).
export const getLayoutById = (id: string | null | undefined): LayoutConfig | undefined =>
  getAllLayouts().find((l) => l.id === id)