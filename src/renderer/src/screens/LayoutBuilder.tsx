import { useState } from 'react'
import { Button } from '../components/Button'
import { ColorRow } from '../components/ColorRow'
import { FontPicker } from '../components/FontPicker'
import { LayoutPreview } from '../components/LayoutPreview'
import { NumberRow, ToggleRow } from '../components/SettingRows'
import { customToLayout, getAllLayouts, slotProblem } from '../config/layouts'
import { blendColors, getTemplateById, readableOn } from '../config/templates'
import { LayoutConfig } from '../types'

export const DEFAULT_BOX_COLOR = '#2563c9' // the brand blue
export const DEFAULT_PILL_COLOR = '#0f2a5c' // the dark brand blue
export const DEFAULT_PRICE_COLOR = '#ffffff'

// `style` = the look (box color, photo border, price). `builtIn` = one of the
// layouts that ship with the app: only its look and price can be changed.
export type Draft = Omit<CustomLayout, 'id'> & { id?: string; style: LayoutStyle; builtIn?: boolean }

// Writes one layout's look into the content (and forgets it when it is all default).
export function withLayoutStyle(content: ContentFile, layoutId: string, style: LayoutStyle): ContentFile {
  const next = { ...content.layoutStyles }
  const plain =
    !style.price && style.amount === undefined && !style.boxColor && !style.borderWidth && !style.priceColor && !style.pillColor && !style.frameColor && !style.images?.length
  if (plain) delete next[layoutId]
  else next[layoutId] = style
  return { ...content, layoutStyles: next }
}

// The starting point for a brand-new layout (its text is the booth name).
export const newDraft = (brand: string): Draft => ({
  name: 'New layout', canvasW: 1200, canvasH: 1800, columns: 2, rows: 2,
  margin: 40, columnGap: 80, rowGap: 30, header: 40, footer: 110, cornerRadius: 14,
  labelText: brand, labelFont: 'Segoe UI', labelSize: 44, labelBold: true, labelPosition: 'bottom',
  style: {}
})

// Paper shapes at 300 dpi.
const CANVASES = [
  { label: 'Strip · 2×6 in', w: 600, h: 1800 },
  { label: '4×6 in portrait', w: 1200, h: 1800 },
  { label: '4×6 in landscape', w: 1800, h: 1200 },
  { label: '5×7 in portrait', w: 1500, h: 2100 },
  { label: '5×7 in landscape', w: 2100, h: 1500 }
]

const PRESETS: { label: string; values: Partial<Draft> & { name: string } }[] = [
  { label: '3-photo strip', values: { name: '3-Photo Strip', canvasW: 600, canvasH: 1800, columns: 1, rows: 3, footer: 160 } },
  { label: '2×2 grid', values: { name: '4-Photo Grid', canvasW: 1200, canvasH: 1800, columns: 2, rows: 2, footer: 110 } },
  { label: '6 photos (2×3)', values: { name: '6-Photo Sheet', canvasW: 1200, canvasH: 1800, columns: 2, rows: 3, footer: 110 } },
  { label: 'Landscape 2×2', values: { name: 'Landscape Grid', canvasW: 1800, canvasH: 1200, columns: 2, rows: 2, footer: 110 } }
]

type Tab = 'layout' | 'text' | 'images' | 'price'
const TAB_NAMES: Record<Tab, string> = { layout: 'Layout & photos', text: 'Text', images: 'Images', price: 'Price label' }

export function LayoutBuilder(props: {
  draft: Draft
  setDraft: (d: Draft) => void
  content: ContentFile
  note: string
  onSave: (result: { entry: CustomLayout | null; id: string; style: LayoutStyle }) => Promise<void>
  onCancel: () => void
}): React.JSX.Element {
  const { draft, setDraft, content, note, onSave, onCancel } = props
  const set = (patch: Partial<Draft>): void => setDraft({ ...draft, ...patch })
  const st = draft.style
  const setStyle = (patch: Partial<LayoutStyle>): void => set({ style: { ...st, ...patch } })

  const [tab, setTab] = useState<Tab>('layout')
  const [previewAs, setPreviewAs] = useState<'screen' | 'strip'>('screen')
  const [fontOpen, setFontOpen] = useState(false)
  const [imgSel, setImgSel] = useState(0)
  const [imgError, setImgError] = useState('')
  const tabs: Tab[] = draft.builtIn ? ['layout', 'images', 'price'] : ['layout', 'text', 'images', 'price']
  const images = st.images ?? []
  const sel = Math.min(imgSel, images.length - 1)
  const setImage = (index: number, patch: Partial<LayoutImage>): void =>
    setStyle({ images: images.map((im, j) => (j === index ? { ...im, ...patch } : im)) })
  const addImage = async (): Promise<void> => {
    setImgError('')
    try {
      const picked = await window.api.contentPickPng()
      if (!picked) return
      const file = await window.api.contentStoreFrame(picked.bytes)
      const next = [...images, { file, x: 50, y: 12, size: 40, rotation: 0 }]
      setStyle({ images: next })
      setImgSel(next.length - 1)
      setPreviewAs('strip')
    } catch (e) {
      setImgError(e instanceof Error ? e.message : String(e))
    }
  }

  // Layering: the first image is at the back, the last one is in front.
  const moveImage = (index: number, direction: -1 | 1): void => {
    const j = index + direction
    if (j < 0 || j >= images.length) return
    const next = [...images]
    ;[next[index], next[j]] = [next[j], next[index]]
    setStyle({ images: next })
    setImgSel(j)
  }

  const removeImage = (index: number): void => {
    const next = images.filter((_, j) => j !== index)
    setStyle({ images: next.length > 0 ? next : undefined })
    setImgSel(Math.max(0, index - 1))
  }

  const custom: CustomLayout = { ...draft, id: draft.id ?? 'custom-preview' }
  const problem = draft.builtIn ? null : slotProblem(custom)
  const base: LayoutConfig = (draft.builtIn && getAllLayouts().find((l) => l.id === draft.id)) || customToLayout(custom)
  // The layout as the guest will see it: with its look and price applied.
  const preview: LayoutConfig = {
    ...base,
    boxColor: st.boxColor, price: st.price, amount: st.amount, priceColor: st.priceColor, pillColor: st.pillColor,
    photoBorderWidth: st.borderWidth, photoBorderColor: st.borderColor, images: st.images
  }
  // The strip preview uses the color frame when one is set.
  const white = getTemplateById('white-solid')
  const stripTemplate = white && st.frameColor
    ? { ...white, backgroundColor: st.frameColor, textColor: readableOn(st.frameColor), slotColor: blendColors(st.frameColor, readableOn(st.frameColor), 0.12) }
    : white
  const hasFrames = draft.id ? content.customTemplates.some((t) => t.layoutId === draft.id) : false
  const isDefaultName = !draft.name || draft.name === 'New layout' || PRESETS.some((p) => p.values.name === draft.name)
  const aspect = preview.canvas.width / preview.canvas.height

  // Is the text taller than the empty space it sits in?
  const room = draft.labelPosition === 'top' ? draft.header : draft.footer
  const tight = draft.labelText.trim() !== '' && room < draft.labelSize * 1.25

  const goTab = (t: Tab): void => {
    setTab(t)
    setPreviewAs(t === 'text' || t === 'images' ? 'strip' : 'screen') // text and pictures show on the strip preview
  }

  const submit = async (): Promise<void> => {
    if (draft.builtIn && draft.id) {
      await onSave({ entry: null, id: draft.id, style: draft.style })
      return
    }
    const id = draft.id ?? `custom-${Math.random().toString(36).slice(2, 10)}`
    const { style, builtIn, ...rest } = draft
    void builtIn
    await onSave({ entry: { ...rest, id, name: draft.name.trim() || 'New layout' }, id, style })
  }

  return (
    <div className="cm-split">
      <div className="cm-form">
        <h2 className="group-title" style={{ marginTop: 0 }}>
          {draft.builtIn ? `Edit “${draft.name}”` : draft.id ? 'Edit layout' : 'New layout'}
        </h2>

        <div className="tabs" style={{ marginBottom: 18 }}>
          {tabs.map((t) => (
            <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => goTab(t)}>
              {TAB_NAMES[t]}
            </button>
          ))}
        </div>

        {/* ---------------- Layout & photos ---------------- */}
        {tab === 'layout' && (
          <>
            {draft.builtIn ? (
              <div className="notice" style={{ marginBottom: 14 }}>
                This layout comes with the app, so its photos and spacing are fixed. You can change its look and price.
              </div>
            ) : (
              <>
                <div className="row-label" style={{ marginBottom: 8 }}>Start from</div>
                <div className="cm-chips">
                  {PRESETS.map((p) => (
                    <button
                      key={p.label}
                      className="chip"
                      onClick={() => setDraft({ ...draft, ...p.values, name: isDefaultName ? p.values.name : draft.name })}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="row">
                  <div className="row-text"><div className="row-label">Name</div></div>
                  <input className="text-input" value={draft.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} />
                </div>

                <div className="row-label" style={{ margin: '14px 0 8px' }}>Paper shape</div>
                <div className="cm-chips">
                  {CANVASES.map((c) => (
                    <button
                      key={c.label}
                      className={`chip ${draft.canvasW === c.w && draft.canvasH === c.h ? 'on' : ''}`}
                      onClick={() => set({ canvasW: c.w, canvasH: c.h })}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                <div className="cm-group">Photos</div>
                <NumberRow label="Photos across" value={draft.columns} min={1} max={4} step={1} onChange={(v) => set({ columns: v })} />
                <NumberRow label="Photos down" value={draft.rows} min={1} max={6} step={1} onChange={(v) => set({ rows: v })} />

                <div className="cm-group">Spacing</div>
                <NumberRow label="Side border" hint="Space at the left and right edges" value={draft.margin} min={0} max={150} step={5} unit=" px" onChange={(v) => set({ margin: v })} />
                <NumberRow label="Space at the top" hint="Above the first row of photos" value={draft.header} min={0} max={300} step={5} unit=" px" onChange={(v) => set({ header: v })} />
                <NumberRow label="Space at the bottom" hint="Below the last row of photos (room for the text)" value={draft.footer} min={0} max={300} step={5} unit=" px" onChange={(v) => set({ footer: v })} />
                <NumberRow label="Middle border" hint="Space between photos side by side (where you cut a two-strip print)" value={draft.columnGap} min={0} max={200} step={2} unit=" px" onChange={(v) => set({ columnGap: v })} />
                <div className="row">
                  <div className="row-text">
                    <div className="row-label">Balance for cutting</div>
                    <div className="row-hint">Sets the middle border to double the side border, so each half has an equal border on both sides after you cut</div>
                  </div>
                  <button className="chip" onClick={() => set({ columnGap: Math.min(200, draft.margin * 2) })}>
                    Balance ({Math.min(200, draft.margin * 2)} px)
                  </button>
                </div>
                <NumberRow label="Space between rows" hint="Between photos that sit above and below each other" value={draft.rowGap} min={0} max={120} step={5} unit=" px" onChange={(v) => set({ rowGap: v })} />

                <div className="cm-group">Photo corners</div>
                <ToggleRow label="Rounded corners" hint="Off = square photo corners" value={draft.cornerRadius > 0} onChange={(v) => set({ cornerRadius: v ? 14 : 0 })} />
                {draft.cornerRadius > 0 && (
                  <NumberRow label="Roundness" value={draft.cornerRadius} min={2} max={60} step={2} unit=" px" onChange={(v) => set({ cornerRadius: v })} />
                )}
              </>
            )}

            <div className="cm-group">Color frame</div>
            <ColorRow
              label="Frame color"
              hint={st.frameColor ? 'Guests can pick a "Custom color" frame for this layout' : 'Off. Pick a color to add a plain "Custom color" frame, no picture needed'}
              value={st.frameColor ?? '#ffffff'}
              onChange={(v) => setStyle({ frameColor: v })}
              resetLabel="Remove"
              onReset={st.frameColor ? () => setStyle({ frameColor: undefined }) : undefined}
            />
            {!draft.builtIn && (
              <ColorRow
                label="Text color"
                hint={draft.labelColor ? 'Used for the text on the strip' : 'Automatic: black or white, whichever reads best on each frame'}
                value={draft.labelColor ?? (st.frameColor ? readableOn(st.frameColor) : '#0f2a5c')}
                onChange={(v) => set({ labelColor: v })}
                resetLabel="Automatic"
                onReset={draft.labelColor ? () => set({ labelColor: undefined }) : undefined}
              />
            )}

            <div className="cm-group">Photo border &amp; box color</div>
            <NumberRow
              label="Photo border width"
              hint="A colored border around each photo, in pixels (0 = none)"
              value={st.borderWidth ?? 0}
              min={0}
              max={60}
              step={2}
              unit=" px"
              onChange={(v) => setStyle({ borderWidth: v > 0 ? v : undefined, borderColor: v > 0 ? st.borderColor : undefined })}
            />
            <ColorRow label="Photo border color" value={st.borderColor ?? '#ffffff'} onChange={(v) => setStyle({ borderColor: v })} />
            <ColorRow
              label="Box color"
              hint="The numbered boxes on the Choose your layout screen"
              value={st.boxColor ?? DEFAULT_BOX_COLOR}
              onChange={(v) => setStyle({ boxColor: v.toLowerCase() === DEFAULT_BOX_COLOR ? undefined : v })}
              onReset={() => setStyle({ boxColor: undefined })}
            />
          </>
        )}

        {/* ---------------- Text ---------------- */}
        {tab === 'text' && (
          <>
            <div className="cm-group" style={{ marginTop: 0 }}>Text on the strip</div>
            <div className="row">
              <div className="row-text">
                <div className="row-label">Text</div>
                <div className="row-hint">Leave empty for no text. Shown on simple (solid color) templates.</div>
              </div>
              <input className="text-input" value={draft.labelText} maxLength={40} onChange={(e) => set({ labelText: e.target.value })} />
            </div>
            <div className="row">
              <div className="row-text">
                <div className="row-label">Font</div>
                <div className="row-hint">Any font installed on this computer</div>
              </div>
              <button className="chip" style={{ fontFamily: `"${draft.labelFont}", "Segoe UI", sans-serif` }} onClick={() => setFontOpen(true)}>
                {draft.labelFont} ✎
              </button>
            </div>
            <NumberRow label="Text size" value={draft.labelSize} min={12} max={240} step={2} unit=" px" onChange={(v) => set({ labelSize: v })} />
            <ToggleRow label="Bold" value={draft.labelBold} onChange={(v) => set({ labelBold: v })} />
            <ColorRow
              label="Text color"
              hint={draft.labelColor ? undefined : "Now using each template's own text color"}
              value={draft.labelColor ?? '#0f2a5c'}
              onChange={(v) => set({ labelColor: v })}
              resetLabel="Use template color"
              onReset={() => set({ labelColor: undefined })}
            />
            <div className="row-label" style={{ margin: '14px 0 8px' }}>Position</div>
            <div className="cm-chips">
              <button className={`chip ${draft.labelPosition === 'top' ? 'on' : ''}`} onClick={() => set({ labelPosition: 'top' })}>Top</button>
              <button className={`chip ${draft.labelPosition === 'bottom' ? 'on' : ''}`} onClick={() => set({ labelPosition: 'bottom' })}>Bottom</button>
            </div>
            {tight && (
              <div className="warn">
                The text is taller than the space for it. Raise the &quot;Space at the {draft.labelPosition}&quot; (Layout &amp; photos tab) or make the text smaller.
              </div>
            )}
          </>
        )}

        {/* ---------------- Images ---------------- */}
        {tab === 'images' && (
          <>
            <div className="cm-group" style={{ marginTop: 0 }}>Images (logos, event titles)</div>
            <div className="row">
              <div className="row-text">
                <div className="row-label">Add image</div>
                <div className="row-hint">A PNG, ideally with a transparent background. Up to 4. They work with or without text, and appear on top of the strip.</div>
              </div>
              <button className="chip" disabled={images.length >= 4} onClick={addImage}>Add image</button>
            </div>
            {imgError && <div className="warn">{imgError}</div>}

            {images.length > 0 && (
              <>
                <div className="cm-chips" style={{ marginTop: 8 }}>
                  {images.map((_, i) => (
                    <button key={i} className={`chip ${sel === i ? 'on' : ''}`} onClick={() => setImgSel(i)}>Image {i + 1}</button>
                  ))}
                </div>
                <div className="row-hint" style={{ fontSize: 24, margin: '8px 0' }}>
                  Tip: drag the image in the preview to move it.
                  {images.length > 1 && ` Layering: Image 1 is at the back, Image ${images.length} is in front.`}
                </div>
                {images.length > 1 && (
                  <div className="cm-chips" style={{ marginBottom: 8 }}>
                    <button className="chip" disabled={sel <= 0} onClick={() => moveImage(sel, -1)}>▼ Send backward</button>
                    <button className="chip" disabled={sel >= images.length - 1} onClick={() => moveImage(sel, 1)}>▲ Bring forward</button>
                  </div>
                )}
                <NumberRow label="Left / right" hint="Position of the middle of the image (0 = left edge, 100 = right edge)" value={images[sel].x} min={-50} max={150} step={1} unit=" %" onChange={(v) => setImage(sel, { x: v })} />
                <NumberRow label="Up / down" hint="0 = top edge, 100 = bottom edge" value={images[sel].y} min={-50} max={150} step={1} unit=" %" onChange={(v) => setImage(sel, { y: v })} />
                <NumberRow label="Size" hint="Width of the image, as a % of the paper width" value={images[sel].size} min={2} max={200} step={1} unit=" %" onChange={(v) => setImage(sel, { size: v })} />
                <NumberRow label="Rotate" value={images[sel].rotation} min={-180} max={180} step={1} unit="°" onChange={(v) => setImage(sel, { rotation: v })} />
                <div className="cm-chips" style={{ marginTop: 10 }}>
                  <button className="chip" onClick={() => setImage(sel, { x: 50 })}>Center left/right</button>
                  <button className="chip" onClick={() => setImage(sel, { rotation: 0 })}>No rotation</button>
                  <button className="chip danger" onClick={() => removeImage(sel)}>Remove image</button>
                </div>
              </>
            )}
          </>
        )}

        {/* ---------------- Price label ---------------- */}
        {tab === 'price' && (
          <>
            <div className="cm-group" style={{ marginTop: 0 }}>Price label</div>
            <div className="row">
              <div className="row-text">
                <div className="row-label">Price</div>
                <div className="row-hint">Any text, like ₱80 or &quot;Free&quot;. Leave empty for no label</div>
              </div>
              <input className="text-input" value={st.price ?? ''} maxLength={24} onChange={(e) => setStyle({ price: e.target.value || undefined })} />
            </div>
            <NumberRow
              label="Price amount (number)"
              hint={st.amount === undefined ? 'Used to add up the total. Not set: the number in the label is used' : 'Used to add up the total on the copies screen'}
              value={st.amount ?? 0}
              min={0}
              max={5000}
              step={5}
              onChange={(v) => setStyle({ amount: v })}
            />
            <ColorRow
              label="Price text color"
              value={st.priceColor ?? DEFAULT_PRICE_COLOR}
              onChange={(v) => setStyle({ priceColor: v.toLowerCase() === DEFAULT_PRICE_COLOR ? undefined : v })}
              onReset={() => setStyle({ priceColor: undefined })}
            />
            <ColorRow
              label="Pill color"
              hint="The rounded label behind the price"
              value={st.pillColor ?? DEFAULT_PILL_COLOR}
              onChange={(v) => setStyle({ pillColor: v.toLowerCase() === DEFAULT_PILL_COLOR ? undefined : v })}
              onReset={() => setStyle({ pillColor: undefined })}
            />
            <div className="row-hint" style={{ fontSize: 24, marginTop: 10 }}>
              Prices only show to guests when &quot;Show prices on the layout screen&quot; is switched on (Content tab, above the layouts).
            </div>
          </>
        )}

        {hasFrames && !draft.builtIn && <div className="warn">Frames you imported for this layout may no longer line up with the new photo windows.</div>}
        {problem && <div className="warn">{problem}</div>}
        {note && <div className="notice">{note}</div>}

        <div className="admin-actions">
          <Button label="Cancel" variant="secondary" onClick={onCancel} />
          <Button label="Save layout" disabled={!!problem} onClick={submit} />
        </div>
      </div>

      <div className="cm-preview">
        <div className="cm-chips" style={{ justifyContent: 'center' }}>
          <button className={`chip ${previewAs === 'screen' ? 'on' : ''}`} onClick={() => setPreviewAs('screen')}>Layout screen</button>
          <button className={`chip ${previewAs === 'strip' ? 'on' : ''}`} onClick={() => setPreviewAs('strip')}>Strip with text</button>
        </div>
        <LayoutPreview
          layout={preview}
          template={previewAs === 'strip' ? stripTemplate : undefined}
          height={Math.min(520, Math.floor(600 / aspect))}
          selectedImage={sel >= 0 ? sel : null}
          onImageSelect={setImgSel}
          onImageMove={(i, x, y) => setImage(i, { x, y })}
        />
        {previewAs === 'screen' && st.price?.trim() && (
          <div
            className="price-pill"
            style={{ background: st.pillColor ?? DEFAULT_PILL_COLOR, borderColor: st.pillColor ?? DEFAULT_PILL_COLOR, color: st.priceColor ?? DEFAULT_PRICE_COLOR }}
          >
            {st.price.trim()}
          </div>
        )}
        <div className="row-hint" style={{ fontSize: 24 }}>
          {preview.photoCount} photos · each {preview.slots[0].width}×{preview.slots[0].height} px · paper {preview.canvas.width}×{preview.canvas.height} px
        </div>
      </div>

      {fontOpen && (
        <FontPicker
          current={draft.labelFont}
          onClose={() => setFontOpen(false)}
          onPick={(f) => {
            set({ labelFont: f })
            setFontOpen(false)
          }}
        />
      )}
    </div>
  )
}