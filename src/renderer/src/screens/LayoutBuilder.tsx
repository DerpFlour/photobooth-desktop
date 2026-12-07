import { Button } from '../components/Button'
import { LayoutPreview } from '../components/LayoutPreview'
import { NumberRow, ToggleRow } from '../components/SettingRows'
import { customToLayout, slotProblem } from '../config/layouts'
import { getTemplateById } from '../config/templates'

export type Draft = Omit<CustomLayout, 'id'> & { id?: string }

// The starting point for a brand-new layout (its text is the booth name).
export const newDraft = (brand: string): Draft => ({
  name: 'New layout', canvasW: 1200, canvasH: 1800, columns: 2, rows: 2,
  margin: 40, columnGap: 80, rowGap: 30, header: 40, footer: 110, cornerRadius: 14,
  labelText: brand, labelFont: 'Segoe UI', labelSize: 44, labelBold: true, labelPosition: 'bottom'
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

// Fonts that come with Windows (every booth computer has them).
const FONTS = [
  'Segoe UI', 'Segoe UI Light', 'Arial', 'Verdana', 'Trebuchet MS', 'Georgia',
  'Times New Roman', 'Palatino Linotype', 'Courier New', 'Comic Sans MS', 'Brush Script MT', 'Impact'
]

export function LayoutBuilder(props: {
  draft: Draft
  setDraft: (d: Draft) => void
  content: ContentFile
  note: string
  onSave: (entry: CustomLayout) => Promise<void>
  onCancel: () => void
}): React.JSX.Element {
  const { draft, setDraft, content, note, onSave, onCancel } = props
  const set = (patch: Partial<Draft>): void => setDraft({ ...draft, ...patch })

  const custom: CustomLayout = { ...draft, id: draft.id ?? 'custom-preview' }
  const problem = slotProblem(custom)
  const preview = customToLayout(custom)
  const hasFrames = draft.id ? content.customTemplates.some((t) => t.layoutId === draft.id) : false
  const isDefaultName = !draft.name || draft.name === 'New layout' || PRESETS.some((p) => p.values.name === draft.name)
  const aspect = preview.canvas.width / preview.canvas.height

  // Is the text taller than the empty space it sits in?
  const room = draft.labelPosition === 'top' ? draft.header : draft.footer
  const tight = draft.labelText.trim() !== '' && room < draft.labelSize * 1.25

  const submit = async (): Promise<void> => {
    const id = draft.id ?? `custom-${Math.random().toString(36).slice(2, 10)}`
    await onSave({ ...draft, id, name: draft.name.trim() || 'New layout' })
  }

  return (
    <div className="cm-split">
      <div className="cm-form">
        <h2 className="group-title" style={{ marginTop: 0 }}>{draft.id ? 'Edit layout' : 'New layout'}</h2>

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

        <div className="cm-group">Text on the strip</div>
        <div className="row">
          <div className="row-text">
            <div className="row-label">Text</div>
            <div className="row-hint">Leave empty for no text. Shown on simple (solid color) templates.</div>
          </div>
          <input className="text-input" value={draft.labelText} maxLength={40} onChange={(e) => set({ labelText: e.target.value })} />
        </div>
        <div className="row-label" style={{ margin: '14px 0 8px' }}>Font</div>
        <div className="cm-chips">
          {FONTS.map((f) => (
            <button
              key={f}
              className={`chip ${draft.labelFont === f ? 'on' : ''}`}
              style={{ fontFamily: `"${f}", sans-serif` }}
              onClick={() => set({ labelFont: f })}
            >
              {f}
            </button>
          ))}
        </div>
        <NumberRow label="Text size" value={draft.labelSize} min={12} max={240} step={2} unit=" px" onChange={(v) => set({ labelSize: v })} />
        <ToggleRow label="Bold" value={draft.labelBold} onChange={(v) => set({ labelBold: v })} />
        <div className="row-label" style={{ margin: '14px 0 8px' }}>Position</div>
        <div className="cm-chips">
          <button className={`chip ${draft.labelPosition === 'top' ? 'on' : ''}`} onClick={() => set({ labelPosition: 'top' })}>Top</button>
          <button className={`chip ${draft.labelPosition === 'bottom' ? 'on' : ''}`} onClick={() => set({ labelPosition: 'bottom' })}>Bottom</button>
        </div>

        {tight && (
          <div className="warn">
            The text is taller than the space for it. Raise the &quot;Space at the {draft.labelPosition}&quot; or make the text smaller.
          </div>
        )}
        {hasFrames && <div className="warn">Frames you imported for this layout may no longer line up with the new photo windows.</div>}
        {problem && <div className="warn">{problem}</div>}
        {note && <div className="notice">{note}</div>}

        <div className="admin-actions">
          <Button label="Cancel" variant="secondary" onClick={onCancel} />
          <Button label="Save layout" disabled={!!problem} onClick={submit} />
        </div>
      </div>

      <div className="cm-preview">
        <LayoutPreview layout={preview} template={getTemplateById('white-solid')} height={Math.min(560, Math.floor(620 / aspect))} />
        <div className="row-hint" style={{ fontSize: 24 }}>
          {preview.photoCount} photos · each {preview.slots[0].width}×{preview.slots[0].height} px · paper {preview.canvas.width}×{preview.canvas.height} px
        </div>
      </div>
    </div>
  )
}