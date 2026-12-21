import { fontCss, labelFor } from '../config/label'
import { STICKER_BASE } from '../config/stickers'
import { EditState, LayoutConfig, StickerInstance, TemplateConfig } from '../types'
import { applyMatrix, buildPhotoMatrix, Matrix, matrixKey } from './colorMatrix'

// Everything the drawing needs, already loaded.
export type StripAssets = {
  photos: (ImageBitmap | null)[] // one per slot
  photoIds: string[] // used to remember processed photos
  frame: HTMLImageElement | null // the template's transparent PNG, if any
  stickers: Record<string, HTMLImageElement> // by sticker id
  layoutImages?: Record<string, HTMLImageElement> // the layout's own logos / titles, by file
}

// "Cover" crop: the part of an image that fills a box of the given shape.
export function coverSource(
  imgW: number,
  imgH: number,
  boxAspect: number
): { sx: number; sy: number; sw: number; sh: number } {
  let sw: number
  let sh: number
  if (imgW / imgH > boxAspect) {
    sh = imgH
    sw = imgH * boxAspect
  } else {
    sw = imgW
    sh = imgW / boxAspect
  }
  return { sx: (imgW - sw) / 2, sy: (imgH - sh) / 2, sw, sh }
}

// Photos that were already cropped + color-processed for a given size.
// Makes dragging stickers smooth: only the colors need recalculating when a
// slider moves, not when a sticker moves.
const slotCache = new Map<string, HTMLCanvasElement>()
export const clearSlotCache = (): void => slotCache.clear()

function processedSlot(
  img: ImageBitmap,
  id: string,
  tw: number,
  th: number,
  matrix: Matrix | null,
  useCache: boolean,
  mask: WindowMask | null = null
): HTMLCanvasElement {
  const key = `${id}|${tw}x${th}|${matrix ? matrixKey(matrix) : 'none'}|${mask ? mask.id : 'plain'}`
  if (useCache) {
    const hit = slotCache.get(key)
    if (hit) return hit
  }
  const canvas = document.createElement('canvas')
  canvas.width = tw
  canvas.height = th
  const ctx = canvas.getContext('2d', { willReadFrequently: matrix !== null }) as CanvasRenderingContext2D
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  const { sx, sy, sw, sh } = coverSource(img.width, img.height, tw / th)
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th)
  if (matrix) {
    const data = ctx.getImageData(0, 0, tw, th)
    applyMatrix(data.data, matrix)
    ctx.putImageData(data, 0, 0)
  }
  if (mask) {
    // Keep the (already filtered) photo only inside the frame's window.
    ctx.globalCompositeOperation = 'destination-in'
    ctx.drawImage(mask.canvas, 0, 0, tw, th)
    ctx.globalCompositeOperation = 'source-over'
  }
  if (useCache) {
    if (slotCache.size > 80) slotCache.clear()
    slotCache.set(key, canvas)
  }
  return canvas
}

// ---------------------------------------------------------------------------
// Frame windows
// ---------------------------------------------------------------------------
// A frame's see-through "window" can be a little bigger than the layout's
// photo slot (for example after the spacing of a layout was changed). The
// photo is stretched to fill the WHOLE window, so the guest's filter reaches
// every visible part of the photo and no plain background color shows
// through. The frame artwork itself is drawn on top and is never filtered.
type WindowMask = { id: number; x: number; y: number; w: number; h: number; canvas: HTMLCanvasElement }
type PhotoSlotLike = { x: number; y: number; width: number; height: number }

const MASK_SCALE = 0.5 // the window map is made at half size (fast, and plenty exact under the frame)
const MAX_GROW = 40 // a window may reach at most this far (canvas units) beyond its photo slot
let maskCounter = 0
const maskCache = new WeakMap<HTMLImageElement, Map<string, (WindowMask | null)[]>>()

function windowMasks(frame: HTMLImageElement, layout: LayoutConfig): (WindowMask | null)[] {
  let perFrame = maskCache.get(frame)
  if (!perFrame) {
    perFrame = new Map()
    maskCache.set(frame, perFrame)
  }
  const key = `${layout.canvas.width}x${layout.canvas.height}|${layout.slots.map((s) => `${s.x},${s.y},${s.width},${s.height}`).join(';')}`
  const hit = perFrame.get(key)
  if (hit) return hit
  let result: (WindowMask | null)[]
  try {
    result = buildWindowMasks(frame, layout)
  } catch {
    result = layout.slots.map(() => null) // fall back to the plain slot rectangle
  }
  perFrame.set(key, result)
  return result
}

function buildWindowMasks(frame: HTMLImageElement, layout: LayoutConfig): (WindowMask | null)[] {
  const S = MASK_SCALE
  const W = Math.max(1, Math.round(layout.canvas.width * S))
  const H = Math.max(1, Math.round(layout.canvas.height * S))
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const cctx = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
  cctx.drawImage(frame, 0, 0, W, H)
  const px = cctx.getImageData(0, 0, W, H).data

  // 1. Find the see-through areas and label each connected one.
  const open = new Uint8Array(W * H)
  for (let i = 0; i < W * H; i++) open[i] = px[i * 4 + 3] < 64 ? 1 : 0
  const label = new Int32Array(W * H)
  const stack = new Int32Array(W * H)
  let count = 0
  for (let start = 0; start < W * H; start++) {
    if (!open[start] || label[start]) continue
    count++
    let sp = 0
    stack[sp++] = start
    label[start] = count
    while (sp > 0) {
      const p = stack[--sp]
      const x = p % W
      const y = (p - x) / W
      if (x > 0 && open[p - 1] && !label[p - 1]) { label[p - 1] = count; stack[sp++] = p - 1 }
      if (x < W - 1 && open[p + 1] && !label[p + 1]) { label[p + 1] = count; stack[sp++] = p + 1 }
      if (y > 0 && open[p - W] && !label[p - W]) { label[p - W] = count; stack[sp++] = p - W }
      if (y < H - 1 && open[p + W] && !label[p + W]) { label[p + W] = count; stack[sp++] = p + W }
    }
  }

  // 2. Which see-through area does each photo slot sit in?
  const slotLabel = layout.slots.map((s) => {
    const cx = Math.min(W - 1, Math.max(0, Math.round((s.x + s.width / 2) * S)))
    const cy = Math.min(H - 1, Math.max(0, Math.round((s.y + s.height / 2) * S)))
    return label[cy * W + cx]
  })
  const dist = (s: PhotoSlotLike, x: number, y: number): number => {
    const dx = Math.max(s.x - x, 0, x - (s.x + s.width))
    const dy = Math.max(s.y - y, 0, y - (s.y + s.height))
    return Math.hypot(dx, dy)
  }

  // 3. Each slot's window = its slot + the see-through area around it (a little way).
  return layout.slots.map((s, i) => {
    const L = slotLabel[i]
    const sharing = layout.slots.map((_, j) => j).filter((j) => slotLabel[j] === L && L !== 0)
    const x0 = Math.max(0, Math.floor((s.x - MAX_GROW - 4) * S))
    const x1 = Math.min(W, Math.ceil((s.x + s.width + MAX_GROW + 4) * S))
    const y0 = Math.max(0, Math.floor((s.y - MAX_GROW - 4) * S))
    const y1 = Math.min(H, Math.ceil((s.y + s.height + MAX_GROW + 4) * S))
    const bw = x1 - x0
    const bh = y1 - y0
    if (bw < 2 || bh < 2) return null
    const member = new Uint8Array(bw * bh)
    const sx0 = Math.floor((s.x - 3) * S)
    const sx1 = Math.ceil((s.x + s.width + 3) * S)
    const sy0 = Math.floor((s.y - 3) * S)
    const sy1 = Math.ceil((s.y + s.height + 3) * S)
    let any = false
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        let inside = x >= sx0 && x < sx1 && y >= sy0 && y < sy1 // the slot itself always counts
        if (!inside && L !== 0 && label[y * W + x] === L) {
          const cxu = (x + 0.5) / S
          const cyu = (y + 0.5) / S
          const d = dist(s, cxu, cyu)
          if (d <= MAX_GROW) {
            inside = true
            for (const j of sharing) {
              if (j === i) continue
              const dj = dist(layout.slots[j], cxu, cyu)
              if (dj < d || (dj === d && j < i)) { inside = false; break }
            }
          }
        }
        if (inside) { member[(y - y0) * bw + (x - x0)] = 1; any = true }
      }
    }
    if (!any) return null

    // Grow by one step so no hairline can appear at the frame's edge.
    const img = new ImageData(bw, bh)
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        let on = 0
        for (let dy = -1; dy <= 1 && !on; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx
            const ny = y + dy
            if (nx >= 0 && ny >= 0 && nx < bw && ny < bh && member[ny * bw + nx]) { on = 1; break }
          }
        }
        if (on) img.data[(y * bw + x) * 4 + 3] = 255
      }
    }
    const mc = document.createElement('canvas')
    mc.width = bw
    mc.height = bh
    ;(mc.getContext('2d') as CanvasRenderingContext2D).putImageData(img, 0, 0)
    return { id: ++maskCounter, x: x0 / S, y: y0 / S, w: bw / S, h: bh / S, canvas: mc }
  })
}

function drawStickers(
  ctx: CanvasRenderingContext2D,
  list: StickerInstance[],
  images: Record<string, HTMLImageElement>
): void {
  for (const s of list) {
    const img = images[s.stickerId]
    if (!img) continue
    ctx.save()
    ctx.translate(s.x, s.y)
    ctx.rotate(s.rotation)
    ctx.scale(s.scale, s.scale)
    ctx.drawImage(img, -STICKER_BASE / 2, -STICKER_BASE / 2, STICKER_BASE, STICKER_BASE)
    ctx.restore()
  }
}

// Draws the whole strip onto a canvas, `pixelWidth` pixels wide. The editor
// calls this small; export calls it at full print size. SAME code, so the
// preview always matches the file.
export function drawStrip(
  canvas: HTMLCanvasElement,
  o: {
    layout: LayoutConfig
    template: TemplateConfig
    edit: EditState
    assets: StripAssets
    pixelWidth: number
    useCache?: boolean
  }
): void {
  const { layout, template, edit, assets } = o
  const cw = layout.canvas.width
  const ch = layout.canvas.height
  const w = Math.max(1, Math.round(o.pixelWidth))
  const h = Math.max(1, Math.round((w * ch) / cw))
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not create a drawing surface.')
  const k = w / cw // from here on we draw in layout "canvas" units
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.setTransform(k, 0, 0, k, 0, 0)

  // 1. Background
  ctx.fillStyle = template.backgroundColor
  ctx.fillRect(0, 0, cw, ch)

  // 2. Photos (with the guest's color edits)
  const hasFrame = assets.frame !== null
  const bleed = hasFrame ? 3 : 0 // extend under the frame to avoid hairline gaps
  const radius = hasFrame ? 0 : layout.cornerRadius ?? 14 // 0 = square corners (a frame shapes its own corners)
  const matrix = buildPhotoMatrix(edit)
  // With a frame, each photo fills its whole window, so the filter covers it all.
  const masks = assets.frame ? windowMasks(assets.frame, layout) : null

  layout.slots.forEach((s, i) => {
    const img = assets.photos[i]
    const mask = masks?.[i] ?? null
    if (img && mask) {
      const tw = Math.max(1, Math.round(mask.w * k))
      const th = Math.max(1, Math.round(mask.h * k))
      const slot = processedSlot(img, assets.photoIds[i] || String(i), tw, th, matrix, o.useCache ?? false, mask)
      ctx.drawImage(slot, mask.x, mask.y, mask.w, mask.h)
      return
    }
    const rx = s.x - bleed
    const ry = s.y - bleed
    const rw = s.width + bleed * 2
    const rh = s.height + bleed * 2
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(rx, ry, rw, rh, radius)
    ctx.clip()
    if (img) {
      const tw = Math.max(1, Math.round(rw * k))
      const th = Math.max(1, Math.round(rh * k))
      const slot = processedSlot(img, assets.photoIds[i] || String(i), tw, th, matrix, o.useCache ?? false)
      ctx.drawImage(slot, rx, ry, rw, rh)
    } else {
      ctx.fillStyle = template.slotColor
      ctx.fillRect(rx, ry, rw, rh)
    }
    ctx.restore()
  })

  // 2b. A colored border around each photo (drawn just inside the photo's edge)
  const borderWidth = layout.photoBorderWidth ?? 0
  if (borderWidth > 0) {
    ctx.strokeStyle = layout.photoBorderColor ?? '#ffffff'
    ctx.lineWidth = borderWidth * 2 // the outer half is cut off by the clip below
    for (const s of layout.slots) {
      ctx.save()
      ctx.beginPath()
      ctx.roundRect(s.x, s.y, s.width, s.height, radius)
      ctx.clip()
      ctx.stroke()
      ctx.restore()
    }
  }
  
  // 3. Stickers UNDER the frame artwork (visible through the windows)
  drawStickers(ctx, edit.stickers.filter((s) => !s.aboveFrame), assets.stickers)

  // 4. Frame artwork, or footer text for solid-color templates
  if (assets.frame) {
    ctx.drawImage(assets.frame, 0, 0, cw, ch)
  } else {
    const label = labelFor(layout, template)
    if (label) {
      ctx.fillStyle = label.color ?? template.textColor
      ctx.font = fontCss(label)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label.text, cw / 2, label.centerY, cw - 80) // squeezed if it is too wide
    }
  }

  // 4a. A border around the whole strip (universal color frames)
  const edge = template.border
  if (edge && edge.width > 0) {
    ctx.save()
    ctx.strokeStyle = edge.color
    ctx.lineWidth = edge.width * 2 // the outer half falls off the paper
    ctx.strokeRect(0, 0, cw, ch)
    ctx.restore()
  }
  
  // 4b. The layout's own pictures (logos, event titles), on top of the frame
  for (const im of layout.images ?? []) {
    const img = assets.layoutImages?.[im.file]
    if (!img) continue
    const w = (im.size / 100) * cw
    const h = (w * img.naturalHeight) / img.naturalWidth
    ctx.save()
    ctx.translate((im.x / 100) * cw, (im.y / 100) * ch)
    ctx.rotate((im.rotation * Math.PI) / 180)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, -w / 2, -h / 2, w, h)
    ctx.restore()
  }
  
  // 5. Stickers in FRONT of the frame
  drawStickers(ctx, edit.stickers.filter((s) => s.aboveFrame), assets.stickers)
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the picture.'))), type, quality)
  )
}

// A small JPEG copy for galleries, so the home screen never loads big files.
export function makeThumbnail(source: HTMLCanvasElement, maxHeight = 360): Promise<Blob> {
  const k = Math.min(1, maxHeight / source.height)
  const t = document.createElement('canvas')
  t.width = Math.max(1, Math.round(source.width * k))
  t.height = Math.max(1, Math.round(source.height * k))
  const ctx = t.getContext('2d') as CanvasRenderingContext2D
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, t.width, t.height)
  return canvasToBlob(t, 'image/jpeg', 0.8)
}