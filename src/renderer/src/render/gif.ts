import { applyPalette, GIFEncoder, quantize } from 'gifenc'
import { EditState, LayoutConfig, TemplateConfig } from '../types'
import { drawStrip, StripAssets } from './drawStrip'

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

type Composite = { data: ImageData; delay: number }

// How different a pixel must be (red + green + blue differences added up)
// before it counts as "changed". Smaller differences are just camera noise,
// and storing them as "unchanged" makes the file much smaller.
const CHANGE_THRESHOLD = 24

// Keeps every `step`-th footage frame. The time of the skipped frames is added
// to the frame that is kept, so the clip lasts exactly as long. The last frame
// (the finished strip) is always kept.
function thin(frames: Composite[], step: number): Composite[] {
  if (step <= 1) return frames
  const body = frames.slice(0, -1)
  const hold = frames[frames.length - 1]
  const kept: Composite[] = []
  for (let i = 0; i < body.length; i += step) {
    let delay = 0
    for (let j = i; j < Math.min(i + step, body.length); j++) delay += body[j].delay
    kept.push({ data: body[i].data, delay })
  }
  kept.push(hold)
  return kept
}

// Writes the frames as a GIF that only stores what CHANGED between frames.
async function encode(
  frames: Composite[],
  onProgress?: (done: number, total: number) => void
): Promise<Uint8Array> {
  const { width: w, height: h } = frames[0].data
  const pixels = w * h

  // ONE shared palette for the whole clip (built from a sample of frames),
  // so colors don't flicker. Only 255 colors: one slot stays free to mean "unchanged".
  const sampleFrames = Math.min(6, frames.length)
  const stride = 3 // every 3rd pixel is plenty for choosing colors
  const perFrame = Math.ceil(pixels / stride)
  const sample = new Uint8ClampedArray(sampleFrames * perFrame * 4)
  let n = 0
  for (let s = 0; s < sampleFrames; s++) {
    const d = frames[Math.floor((s * (frames.length - 1)) / Math.max(1, sampleFrames - 1))].data.data
    for (let p = 0; p < pixels; p += stride) {
      const i = p * 4
      sample[n++] = d[i]
      sample[n++] = d[i + 1]
      sample[n++] = d[i + 2]
      sample[n++] = d[i + 3]
    }
  }
  const palette = quantize(sample.subarray(0, n), 255)
  const transparentIndex = palette.length // the spare slot at the end = "unchanged"
  const writePalette = [...palette, [0, 0, 0]]

  const gif = GIFEncoder()
  const shown = new Uint8ClampedArray(pixels * 4) // what a viewer currently sees
  for (let f = 0; f < frames.length; f++) {
    const src = frames[f].data.data
    const index = applyPalette(src, palette)

    if (f === 0) {
      // The first frame is stored in full.
      for (let p = 0; p < pixels; p++) {
        const c = palette[index[p]]
        const i = p * 4
        shown[i] = c[0]
        shown[i + 1] = c[1]
        shown[i + 2] = c[2]
      }
    } else {
      // Later frames: pixels that still look like what's on screen become "unchanged".
      for (let p = 0; p < pixels; p++) {
        const i = p * 4
        const diff =
          Math.abs(src[i] - shown[i]) + Math.abs(src[i + 1] - shown[i + 1]) + Math.abs(src[i + 2] - shown[i + 2])
        if (diff <= CHANGE_THRESHOLD) {
          index[p] = transparentIndex
        } else {
          const c = palette[index[p]]
          shown[i] = c[0]
          shown[i + 1] = c[1]
          shown[i + 2] = c[2]
        }
      }
    }

    gif.writeFrame(index, w, h, {
      palette: f === 0 ? writePalette : undefined, // the first frame sets the shared palette
      transparent: f > 0,
      transparentIndex,
      delay: frames[f].delay,
      repeat: 0, // loop forever
      dispose: 1 // leave the previous picture in place (so "unchanged" shows through)
    })
    onProgress?.(f + 1, frames.length)
    await pause()
  }
  gif.finish()
  return gif.bytes()
}

// "width" is sized for a tall 2x6 strip. A landscape layout gets more pixels
// across, so it is just as sharp (about the same number of pixels in total).
// The camera footage is recorded at this same size (see Capture.tsx).
export function clipPixelWidth(layout: LayoutConfig, width: number): number {
  const aspect = layout.canvas.width / layout.canvas.height
  return aspect > 1 ? Math.round(width * Math.sqrt(3 * aspect)) : width
}

// Builds the animated strip: the finished strip's frame, filter and stickers,
// with EVERY photo window playing its own footage at the same time, ending on
// a pause with the finished photos. It reuses drawStrip(), the same drawing
// function as the editor preview and the saved strip, so the look is identical.
export async function renderClipGif(o: {
  layout: LayoutConfig
  template: TemplateConfig
  edit: EditState
  finalAssets: StripAssets // the finished photos, frame and stickers
  shots: Record<string, ImageData[]> // footage by photo id
  fps: number
  width: number // width of the animated strip in pixels
  holdMs: number // pause on the finished strip
  maxBytes: number // if the clip would be bigger, frames are dropped until it fits
  onProgress?: (label: string, done: number, total: number) => void
}): Promise<Uint8Array | null> {
  const { layout, template, edit, finalAssets, shots, fps, width, holdMs, maxBytes, onProgress } = o
  const ids = finalAssets.photoIds
  const longest = Math.max(0, ...ids.map((id) => shots[id]?.length ?? 0))
  if (longest === 0) return null // nothing was recorded

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
  const read = (): ImageData => ctx.getImageData(0, 0, canvas.width, canvas.height)

  const frames: Composite[] = []
  const delay = Math.max(20, Math.round(1000 / fps))
  const pixelWidth = clipPixelWidth(layout, width)
  const total = longest + 1 // the footage, plus the finished strip

  // Frame t of the clip shows footage frame t in EVERY window at once.
  for (let t = 0; t < longest; t++) {
    const opened: ImageBitmap[] = []
    const photos = await Promise.all(
      ids.map(async (id, i) => {
        const list = shots[id]
        if (!list || list.length === 0) return finalAssets.photos[i] ?? null // no footage: show the still
        const bitmap = await createImageBitmap(list[Math.min(t, list.length - 1)])
        opened.push(bitmap)
        return bitmap
      })
    )
    drawStrip(canvas, { layout, template, edit, assets: { ...finalAssets, photos }, pixelWidth, useCache: false })
    frames.push({ data: read(), delay })
    opened.forEach((b) => b.close())
    onProgress?.('Creating your behind-the-scenes clip…', t + 1, total)
    await pause()
  }

  // The last frame: the finished strip, held for a moment.
  drawStrip(canvas, { layout, template, edit, assets: finalAssets, pixelWidth, useCache: false })
  frames.push({ data: read(), delay: Math.max(100, Math.round(holdMs)) })

  // Encode. If the file is bigger than allowed, drop frames and try again.
  let best: Uint8Array | null = null
  for (const step of [1, 2, 3, 4]) {
    const label = step === 1 ? 'Finishing your clip…' : 'Making your clip a little smaller…'
    best = await encode(thin(frames, step), (done, count) => onProgress?.(label, done, count))
    if (best.length <= maxBytes) break
  }
  return best
}