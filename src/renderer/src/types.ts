export type PhotoSlot = { x: number; y: number; width: number; height: number }

// A photo layout. Adding a new layout = adding one object of this type.
export type LayoutConfig = {
  id: string
  name: string
  description: string
  photoCount: number // always equals slots.length
  canvas: { width: number; height: number } // design space the slots use
  slots: PhotoSlot[]
  output: { width: number; height: number } // final exported pixel size
  enabled: boolean
  header?: number // empty space above the photos (canvas pixels)
  footer?: number // empty space below the photos
  cornerRadius?: number // 0 = square photo corners
  label?: { text: string; family: string; size: number; bold: boolean; position: 'top' | 'bottom'; color?: string }  // Set by the admin (Content > Look & price). Not part of the layout's shape.
  boxColor?: string // the numbered boxes on the layout screen (default: the brand blue)
  price?: string // shown under the layout when prices are switched on
  amount?: number // the price as a number (undefined = the number in the label)
  priceColor?: string // the price text
  pillColor?: string // the rounded label behind the price
  photoBorderWidth?: number // colored border around each photo (canvas pixels)
  photoBorderColor?: string
  images?: LayoutImage[] // logos / event titles placed on the strip
}

// A frame/template. `overlays` maps a layout id to a transparent PNG file
// name (built-in frames: a file in assets/frames; imported frames: a file in
// the data folder). No overlay = solid colors.
export type TemplateConfig = {
  id: string
  name: string
  layoutIds: string[] | 'all'
  backgroundColor: string
  slotColor: string
  textColor: string
  footerText: string
  overlays?: Record<string, string>
  border?: { width: number; color: string } // a border around the whole strip (color frames)
  enabled?: boolean // false = hidden from guests (still used by old sessions)
  custom?: boolean // imported by the admin (can be deleted)
  category?: string // its own (first) category
  categories?: string[] // every category it appears under, in the picker
}

// A photo taken by the camera. It lives in memory until the session ends.
export type CapturedPhoto = {
  id: string
  blob: Blob
  url: string // temporary address the screen can show (blob: URL)
  width: number
  height: number
}

// ---------- editing ----------

// Manual adjustments. Sliders use -100..100 (hue uses -180..180). 0 = no change.
export type Adjustments = {
  hue: number
  saturation: number
  lightness: number
  brightness: number
  contrast: number
}

// A sticker in the catalog. `file` is a PNG name in assets/stickers.
export type StickerDef = { id: string; name: string; file: string }

// One sticker placed on the strip. Position is its CENTER, in layout canvas units.
export type StickerInstance = {
  id: string // unique per placed sticker
  stickerId: string // which catalog sticker it is
  x: number
  y: number
  scale: number
  rotation: number // radians
  aboveFrame: boolean // false = drawn under the frame artwork
}

// Everything the guest changed in the editor.
export type EditState = {
  filterId: string
  adjustments: Adjustments
  stickers: StickerInstance[] // array order = layer order (last is on top)
}