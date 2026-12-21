import { useEffect, useState } from 'react'
import { Button } from '../components/Button'
import { Confirm } from '../components/Confirm'
import { ColorFrameEditor } from '../components/ColorFrameEditor'
import { LayoutPreview } from '../components/LayoutPreview'
import { PresetsPanel } from '../components/PresetsPanel'
import { Overlay } from '../components/Overlay'
import { stickerUrl } from '../config/assets'
import { getAllLayouts, isCustomLayoutId } from '../config/layouts'
import { allStickerCategories, STICKERS, stickerCategoriesOf } from '../config/stickers'
import { categoriesOf, getAllTemplates, getTemplateById, sortCategories } from '../config/templates'
import { saveContent, useContent } from '../state/content'
import { useSettings } from '../state/settings'
import { Draft, LayoutBuilder, newDraft, withLayoutStyle } from './LayoutBuilder'
import { LayoutConfig, TemplateConfig } from '../types'

// ---------------------------------------------------------------------------
// Helpers: the guide picture and the frame check
// ---------------------------------------------------------------------------

// A picture showing where the photo windows are, to design a frame on top of.
async function guideBytes(layout: LayoutConfig): Promise<ArrayBuffer> {
  const canvas = document.createElement('canvas')
  canvas.width = layout.canvas.width
  canvas.height = layout.canvas.height
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  ctx.fillStyle = '#f2f6fb'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  layout.slots.forEach((s, i) => {
    ctx.beginPath()
    ctx.roundRect(s.x, s.y, s.width, s.height, 14)
    ctx.fillStyle = '#7fb2f0'
    ctx.fill()
    ctx.strokeStyle = '#2563c9'
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.font = "bold 90px 'Segoe UI', sans-serif"
    ctx.fillText(String(i + 1), s.x + s.width / 2, s.y + s.height / 2 - 30)
    ctx.font = "28px 'Segoe UI', sans-serif"
    ctx.fillText(`${s.width}×${s.height} px`, s.x + s.width / 2, s.y + s.height / 2 + 50)
  })
  ctx.fillStyle = '#44556f'
  ctx.font = "24px 'Segoe UI', sans-serif"
  ctx.fillText(
    `${layout.name} · ${canvas.width}×${canvas.height} px · keep the blue windows TRANSPARENT`,
    canvas.width / 2,
    canvas.height - 28
  )
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the guide picture.'))), 'image/png')
  )
  return blob.arrayBuffer()
}

// Checks an imported frame: right shape, and every photo window transparent.
async function checkFrame(bytes: ArrayBuffer, layout: LayoutConfig): Promise<{ ok: boolean; message: string }> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  } catch {
    return { ok: false, message: 'That file is not a readable PNG picture.' }
  }
  const { width: w, height: h } = bitmap
  const want = layout.canvas.width / layout.canvas.height
  if (Math.abs(w / h / want - 1) > 0.015) {
    bitmap.close()
    return {
      ok: false,
      message: `This picture is ${w}×${h} px, but "${layout.name}" is ${layout.canvas.width}×${layout.canvas.height} px (a different shape). Make the frame the same shape. The guide image shows the exact size.`
    }
  }
  const scale = Math.min(1, 1200 / w)
  const cw = Math.round(w * scale)
  const ch = Math.round(h * scale)
  const canvas = document.createElement('canvas')
  canvas.width = cw
  canvas.height = ch
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
  ctx.drawImage(bitmap, 0, 0, cw, ch)
  bitmap.close()
  const k = cw / layout.canvas.width
  const alphaAt = (x: number, y: number): number => ctx.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data[3]
  const spots: [number, number][] = [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]
  for (let i = 0; i < layout.slots.length; i++) {
    const s = layout.slots[i]
    if (spots.some(([px, py]) => alphaAt(s.x + s.width * px, s.y + s.height * py) > 25)) {
      return {
        ok: false,
        message: `Photo window ${i + 1} is not transparent, so the photo would be hidden behind the frame. Erase the window area and export as a PNG with transparency.`
      }
    }
  }
  return { ok: true, message: `Looks good: ${w}×${h} px, and all ${layout.slots.length} photo windows are transparent.` }
}

// A preview of an imported frame over stand-in photos.
function FramePreview({ layout, url, height }: { layout: LayoutConfig; url: string; height: number }): React.JSX.Element {
  const k = height / layout.canvas.height
  return (
    <div className="lp" style={{ width: layout.canvas.width * k, height, background: '#fff' }}>
      {layout.slots.map((s, i) => (
        <div
          key={i}
          className="lp-slot"
          style={{
            left: s.x * k, top: s.y * k, width: s.width * k, height: s.height * k,
            borderRadius: 6, background: 'linear-gradient(145deg, #f2c9b0, #8f9bd6)'
          }}
        />
      ))}
      <img className="lp-frame" src={url} alt="" />
    </div>
  )
}

type Ask = { title: string; message: string; yes: string; run: () => Promise<void> }

// ---------------------------------------------------------------------------
// The tab
// ---------------------------------------------------------------------------
export function AdminContent(): React.JSX.Element {
  const content = useContent() // re-draw whenever the content changes
  const [view, setView] = useState<'list' | 'layout' | 'frame'>('list')
  const { settings } = useSettings()
  const brand = settings.brandName || 'Click'
  const [draft, setDraft] = useState<Draft>(() => newDraft(brand))
  const [note, setNote] = useState('')
  const [ask, setAsk] = useState<Ask | null>(null)
  const [catFor, setCatFor] = useState<TemplateConfig | null>(null)

  const layouts = getAllLayouts()
  const templates = getAllTemplates()
  const sample = getTemplateById('white-solid')

  const save = async (next: ContentFile, done = ''): Promise<boolean> => {
    try {
      await saveContent(next)
      setNote(done)
      return true
    } catch (e) {
      setNote(`Could not save: ${e instanceof Error ? e.message : String(e)}`)
      return false
    }
  }

  const toggleLayout = (l: LayoutConfig): void => {
    const turnOn = !l.enabled
    if (!turnOn && layouts.filter((x) => x.enabled).length <= 1) {
      setNote('Keep at least one layout switched on.')
      return
    }
    void save({ ...content, layoutEnabled: { ...content.layoutEnabled, [l.id]: turnOn } })
  }

  const toggleTemplate = (t: TemplateConfig): void => {
    const turnOn = t.enabled === false
    if (!turnOn) {
      const remaining = templates.filter((x) => x.id !== t.id && x.enabled !== false)
      const stuck = layouts.find(
        (l) => l.enabled && !remaining.some((x) => x.layoutIds === 'all' || x.layoutIds.includes(l.id))
      )
      if (stuck) {
        setNote(`Keep at least one frame switched on for "${stuck.name}".`)
        return
      }
    }
    void save({ ...content, templateEnabled: { ...content.templateEnabled, [t.id]: turnOn } })
  }

  const saveGuide = async (l: LayoutConfig): Promise<void> => {
    try {
      await window.api.contentSaveGuide(l.id, await guideBytes(l))
      setNote('Guide image saved in Documents\\Click frame guides (the folder is open). Design your frame on top of it.')
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    }
  }

  const askDeleteLayout = (l: LayoutConfig): void =>
    setAsk({
      title: `Delete "${l.name}"?`,
      message: 'The layout and the frames you imported for it will be removed. Photos already taken with it are kept.',
      yes: 'Delete',
      run: async () => {
        const layoutEnabled = { ...content.layoutEnabled }
        delete layoutEnabled[l.id]
        const gone = content.customTemplates.filter((t) => t.layoutId === l.id).map((t) => t.id)
        const templateEnabled = { ...content.templateEnabled }
        const templateCategories = { ...content.templateCategories }
        gone.forEach((id) => {
          delete templateEnabled[id]
          delete templateCategories[id]
        })
        await save(
          {
            ...content,
            customLayouts: content.customLayouts.filter((x) => x.id !== l.id),
            customTemplates: content.customTemplates.filter((t) => t.layoutId !== l.id),
            layoutEnabled,
            templateEnabled,
            templateCategories,
            layoutOrder: content.layoutOrder.filter((id) => id !== l.id),
            layoutStyles: Object.fromEntries(Object.entries(content.layoutStyles).filter(([id]) => id !== l.id))
          },
          `Deleted "${l.name}".`
        )
      }
    })

  const askDeleteFrame = (t: TemplateConfig): void =>
    setAsk({
      title: `Delete the frame "${t.name}"?`,
      message: 'Photos already taken with it are kept.',
      yes: 'Delete',
      run: async () => {
        const templateEnabled = { ...content.templateEnabled }
        const templateCategories = { ...content.templateCategories }
        delete templateEnabled[t.id]
        delete templateCategories[t.id]
        await save(
          {
            ...content,
            customTemplates: content.customTemplates.filter((x) => x.id !== t.id),
            templateEnabled,
            templateCategories
          },
          `Deleted "${t.name}".`
        )
      }
    })

  const layoutName = (id: string): string => layouts.find((l) => l.id === id)?.name ?? id

  // Categories in the order guests see them (including ones whose frames are switched off).
  const orderedCategories = sortCategories(
    Array.from(new Set(templates.flatMap(categoriesOf))),
    content.categoryOrder
  )
  const moveCategory = (name: string, direction: -1 | 1): void => {
    const list = [...orderedCategories]
    const i = list.indexOf(name)
    const j = i + direction
    if (i < 0 || j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    void save({ ...content, categoryOrder: list }, `“${name}” moved.`)
  }
  // Delete a frame category. Frames only in it move to "More" (they are not deleted).
  const askDeleteCategory = (name: string): void =>
    setAsk({
      title: `Delete the category "${name}"?`,
      message: 'The frames are not deleted. A frame that is in no other category moves to "More".',
      yes: 'Delete',
      run: async () => {
        const fallback = name === 'More' ? 'Other' : 'More'
        const templateCategories = { ...content.templateCategories }
        templates.forEach((t) => {
          const cats = categoriesOf(t)
          if (!cats.includes(name)) return
          const rest = cats.filter((c) => c !== name)
          templateCategories[t.id] = rest.length > 0 ? rest : [fallback]
        })
        await save(
          { ...content, templateCategories, categoryOrder: content.categoryOrder.filter((c) => c !== name) },
          `Deleted the category "${name}".`
        )
      }
    })

  // Move a layout up or down. Guests see the layouts in this order.
  const moveLayout = (id: string, direction: -1 | 1): void => {
    const list = layouts.map((l) => l.id)
    const i = list.indexOf(id)
    const j = i + direction
    if (i < 0 || j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    void save({ ...content, layoutOrder: list })
  }

  // ----- Sticker categories -----
  const stickerCats = allStickerCategories(content)
  const [newStickerCat, setNewStickerCat] = useState('')
  const [stickerFor, setStickerFor] = useState<(typeof STICKERS)[number] | null>(null)
  const [section, setSection] = useState<'presets' | 'layouts' | 'frames' | 'stickers'>('layouts')
  const [colorFrame, setColorFrame] = useState<CustomTemplate | 'new' | null>(null)

  // Every section and screen opens at the top.
  useEffect(() => {
    document.querySelector('.admin-body')?.scrollTo({ top: 0 })
  }, [view, section])

  const addStickerCategory = (): void => {
    const name = newStickerCat.trim().slice(0, 24)
    if (!name) return
    if (stickerCats.some((c) => c.toLowerCase() === name.toLowerCase())) {
      setNote(`There is already a sticker category called "${name}".`)
      return
    }
    setNewStickerCat('')
    void save({ ...content, stickerCategoryList: [...stickerCats, name] }, `Added the sticker category "${name}".`)
  }
  const moveStickerCategory = (name: string, direction: -1 | 1): void => {
    const list = [...stickerCats]
    const i = list.indexOf(name)
    const j = i + direction
    if (i < 0 || j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    void save({ ...content, stickerCategoryList: list })
  }
  const toggleStickerCategoryHidden = (name: string): void => {
    const hidden = content.stickerCategoryHidden.includes(name)
    void save({
      ...content,
      stickerCategoryList: stickerCats,
      stickerCategoryHidden: hidden
        ? content.stickerCategoryHidden.filter((c) => c !== name)
        : [...content.stickerCategoryHidden, name]
    })
  }
  const askDeleteStickerCategory = (name: string): void =>
    setAsk({
      title: `Delete the sticker category "${name}"?`,
      message: 'The stickers are not deleted. They just leave this category.',
      yes: 'Delete',
      run: async () => {
        const stickerCategories: Record<string, string[]> = {}
        for (const [id, cats] of Object.entries(content.stickerCategories)) {
          const rest = cats.filter((c) => c !== name)
          if (rest.length > 0) stickerCategories[id] = rest
        }
        await save(
          {
            ...content,
            stickerCategories,
            stickerCategoryList: stickerCats.filter((c) => c !== name),
            stickerCategoryHidden: content.stickerCategoryHidden.filter((c) => c !== name)
          },
          `Deleted the sticker category "${name}".`
        )
      }
    })

  // ---------------- Layout builder ----------------
  if (view === 'layout') {
    const submit = async ({ entry, id, style }: { entry: CustomLayout | null; id: string; style: LayoutStyle }): Promise<void> => {
      let next: ContentFile = content
      if (entry) {
        const list = draft.id
          ? content.customLayouts.map((l) => (l.id === entry.id ? entry : l))
          : [...content.customLayouts, entry]
        next = { ...content, customLayouts: list }
      }
      if (await save(withLayoutStyle(next, id, style), `Saved "${entry?.name ?? draft.name}".`)) setView('list')
    }
    return (
      <LayoutBuilder
        draft={draft}
        setDraft={setDraft}
        content={content}
        note={note}
        onSave={submit}
        onCancel={() => { setNote(''); setView('list') }}
      />
    )
  }

  // ---------------- Frame import ----------------
  if (view === 'frame') {
    return (
      <FrameWizard
        layouts={layouts}
        content={content}
        onSave={save}
        onGuide={saveGuide}
        onClose={() => setView('list')}
        note={note}
        setNote={setNote}
      />
    )
  }

  // ---------------- The lists ----------------
  const firstLayoutFor = (t: TemplateConfig): LayoutConfig | undefined =>
    layouts.find((l) => t.layoutIds === 'all' || t.layoutIds.includes(l.id))

  return (
    <div>
      {note && <div className="notice" style={{ marginTop: 0, marginBottom: 12 }}>{note}</div>}

      <div className="row-hint" style={{ marginBottom: 6, fontSize: 24 }}>
        Preset in use: <b>{content.presets.find((p) => p.id === content.activePreset)?.name ?? 'Default'}</b>. Layout and frame changes you make here only affect this preset.
      </div>
      <div className="subtabs">
        {(['presets', 'layouts', 'frames', 'stickers'] as const).map((id) => (
          <button key={id} className={`chip ${section === id ? 'on' : ''}`} onClick={() => setSection(id)}>
            {id === 'presets' ? 'Presets' : id === 'layouts' ? 'Layouts' : id === 'frames' ? 'Frames' : 'Stickers'}
          </button>
        ))}
      </div>

      {section === 'presets' && <PresetsPanel content={content} save={save} />}

      {section === 'layouts' && (
        <>
      <h2 className="group-title" style={{ marginTop: 0 }}>Layouts</h2>
      <div className="row">
        <div className="row-text">
          <div className="row-label">Build a new layout</div>
          <div className="row-hint">Choose the paper shape and how many photos, with a live preview</div>
        </div>
        <button className="chip" onClick={() => { setNote(''); setDraft(newDraft(brand)); setView('layout') }}>New layout</button>
      </div>
      <div className="row-hint" style={{ margin: '4px 0 10px', fontSize: 24 }}>
        Guests see the layouts in the order below. Use Up and Down to change it.
      </div>
      <div className="row">
        <div className="row-text">
          <div className="row-label">Show prices on the layout screen</div>
          <div className="row-hint">A price label under each layout. Set each price with Edit on the layout below</div>
        </div>
        <button
          className={`switch ${content.pricesEnabled ? 'on' : ''}`}
          onClick={() => void save({ ...content, pricesEnabled: !content.pricesEnabled })}
          aria-label="Show prices on the layout screen"
        >
          <span />
        </button>
      </div>
      {layouts.map((l) => (
        <div className="row" key={l.id}>
          <div className="cm-thumb">
            <LayoutPreview layout={l} template={sample} height={Math.min(120, Math.floor(180 / (l.canvas.width / l.canvas.height)))} />
          </div>
          <div className="row-text">
            <div className="row-label">{l.name}</div>
            <div className="row-hint">
              {l.photoCount} photos · {l.canvas.width}×{l.canvas.height} px{isCustomLayoutId(l.id) ? ' · custom' : ' · built in'}
            </div>
          </div>
          <button className="chip" disabled={layouts[0]?.id === l.id} onClick={() => moveLayout(l.id, -1)}>▲ Up</button>
          <button className="chip" disabled={layouts[layouts.length - 1]?.id === l.id} onClick={() => moveLayout(l.id, 1)}>▼ Down</button>
          <button className="chip" onClick={() => saveGuide(l)}>Guide image</button>
          <button
            className="chip"
            onClick={() => {
              const style = content.layoutStyles[l.id] ?? {}
              const c = content.customLayouts.find((x) => x.id === l.id)
              if (c) setDraft({ ...c, style })
              else setDraft({ ...newDraft(brand), id: l.id, name: l.name, builtIn: true, style }) // built-in: look and price only
              setNote('')
              setView('layout')
            }}
          >
            Edit
          </button>
          {isCustomLayoutId(l.id) && <button className="chip danger" onClick={() => askDeleteLayout(l)}>Delete</button>}
          <button className={`switch ${l.enabled ? 'on' : ''}`} onClick={() => toggleLayout(l)} aria-label={`Show ${l.name} to guests`}>
            <span />
          </button>
        </div>
      ))}

        </>
      )}

      {section === 'frames' && (
        <>
      <h2 className="group-title" style={{ marginTop: 0 }}>Category order</h2>
      <div className="row-hint" style={{ marginBottom: 10, fontSize: 24 }}>
        Guests see the category buttons in this order. Move one up to give it priority.
      </div>
      {orderedCategories.map((name, i) => (
        <div className="row" key={name}>
          <div className="cm-rank">{i + 1}</div>
          <div className="row-text">
            <div className="row-label">{name}</div>
            <div className="row-hint">
              {templates.filter((t) => categoriesOf(t).includes(name)).length} frames
            </div>
          </div>
          <button className="chip" disabled={i === 0} onClick={() => moveCategory(name, -1)}>▲ Up</button>
          <button className="chip" disabled={i === orderedCategories.length - 1} onClick={() => moveCategory(name, 1)}>▼ Down</button>
          <button className="chip danger" onClick={() => askDeleteCategory(name)}>Delete</button>
        </div>
      ))}

      <h2 className="group-title">Frames</h2>
      <div className="row">
        <div className="row-text">
          <div className="row-label">Import your own frame</div>
          <div className="row-hint">A PNG with transparent photo windows, made for one layout</div>
        </div>
        <button className="chip" onClick={() => { setNote(''); setView('frame') }}>Import a frame</button>
      </div>

      <div className="row">
        <div className="row-text">
          <div className="row-label">Create a color frame</div>
          <div className="row-hint">A frame with no picture that works with every layout: choose its color, text color and an optional border</div>
        </div>
        <button className="chip" onClick={() => setColorFrame('new')}>＋ Create color frame</button>
      </div>
      {templates.map((t) => {
        const l = firstLayoutFor(t)
        return (
          <div className="row" key={t.id}>
            <div className="cm-thumb">
              {l && <LayoutPreview layout={l} template={t} height={Math.min(120, Math.floor(180 / (l.canvas.width / l.canvas.height)))} />}
            </div>
            <div className="row-text">
              <div className="row-label">{t.name}</div>
              <div className="row-hint">
                {t.layoutIds === 'all' ? 'Works with every layout' : `For: ${t.layoutIds.map(layoutName).join(', ')}`}
                {t.custom ? (t.layoutIds === 'all' ? ' · your color frame' : ' · imported') : ''}
              </div>
            </div>
            <button className="chip" onClick={() => setCatFor(t)}>{categoriesOf(t).join(' · ')} ✎</button>
            {t.custom && t.layoutIds === 'all' && (
              <button className="chip" onClick={() => setColorFrame(content.customTemplates.find((x) => x.id === t.id) ?? null)}>Edit</button>
            )}
            {t.custom && <button className="chip danger" onClick={() => askDeleteFrame(t)}>Delete</button>}
            <button className={`switch ${t.enabled !== false ? 'on' : ''}`} onClick={() => toggleTemplate(t)} aria-label={`Show ${t.name} to guests`}>
              <span />
            </button>
          </div>
        )
      })}

        </>
      )}

      {section === 'stickers' && (
        <>
      <h2 className="group-title" style={{ marginTop: 0 }}>Stickers</h2>
      <div className="row">
        <div className="row-text">
          <div className="row-label">Show the Stickers menu to guests</div>
          <div className="row-hint">Switch off to skip stickers when it is busy. Guests then only get Filters and Adjust.</div>
        </div>
        <button
          className={`switch ${content.stickersEnabled ? 'on' : ''}`}
          onClick={() => void save({ ...content, stickersEnabled: !content.stickersEnabled })}
          aria-label="Show the Stickers menu to guests"
        >
          <span />
        </button>
      </div>

      <div className="row-label" style={{ margin: '18px 0 6px' }}>Sticker categories</div>
      <div className="row-hint" style={{ marginBottom: 10, fontSize: 24 }}>
        Guests see these as buttons in the Stickers menu (when there are two or more). Hide one to keep it from guests, or delete the ones you do not use.
      </div>
      {stickerCats.length === 0 && <div className="row-hint" style={{ fontSize: 24 }}>No categories yet. Add one below.</div>}
      {stickerCats.map((name, i) => {
        const hidden = content.stickerCategoryHidden.includes(name)
        const count = STICKERS.filter((s) => stickerCategoriesOf(s.id, content).includes(name)).length
        return (
          <div className="row" key={name}>
            <div className="cm-rank">{i + 1}</div>
            <div className="row-text">
              <div className="row-label">{name}</div>
              <div className="row-hint">
                {count} {count === 1 ? 'sticker' : 'stickers'}
                {count === 0 ? ' · not used' : ''}
                {hidden ? ' · hidden from guests' : ''}
              </div>
            </div>
            <button className="chip" disabled={i === 0} onClick={() => moveStickerCategory(name, -1)}>▲ Up</button>
            <button className="chip" disabled={i === stickerCats.length - 1} onClick={() => moveStickerCategory(name, 1)}>▼ Down</button>
            <button className="chip danger" onClick={() => askDeleteStickerCategory(name)}>Delete</button>
            <button
              className={`switch ${hidden ? '' : 'on'}`}
              onClick={() => toggleStickerCategoryHidden(name)}
              aria-label={`Show ${name} to guests`}
            >
              <span />
            </button>
          </div>
        )
      })}
      <div className="row">
        <div className="row-text">
          <div className="row-label">New sticker category</div>
        </div>
        <input
          className="text-input"
          value={newStickerCat}
          maxLength={24}
          onChange={(e) => setNewStickerCat(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addStickerCategory()}
        />
        <button className="chip" disabled={!newStickerCat.trim()} onClick={addStickerCategory}>Add</button>
      </div>

      <div className="row-label" style={{ margin: '18px 0 6px' }}>Put stickers in categories</div>
      {STICKERS.map((st) => {
        const cats = stickerCategoriesOf(st.id, content)
        return (
          <div className="row" key={st.id}>
            <div className="cm-thumb">
              <img src={stickerUrl(st.file)} alt={st.name} style={{ height: 90, width: 90, objectFit: 'contain' }} draggable={false} />
            </div>
            <div className="row-text">
              <div className="row-label">{st.name}</div>
            </div>
            <button className="chip" onClick={() => setStickerFor(st)}>
              {cats.length > 0 ? cats.join(' · ') : 'No category'} ✎
            </button>
          </div>
        )
      })}

        </>
      )}
      {stickerFor && (
        <CategoryPicker
          name={stickerFor.name}
          noun="sticker"
          initial={stickerCategoriesOf(stickerFor.id, content)}
          allowNone
          categories={stickerCats}
          onClose={() => setStickerFor(null)}
          onSave={(chosen) => {
            const target = stickerFor
            setStickerFor(null)
            const stickerCategories = { ...content.stickerCategories }
            if (chosen.length > 0) stickerCategories[target.id] = chosen
            else delete stickerCategories[target.id]
            void save(
              {
                ...content,
                stickerCategories,
                stickerCategoryList: [...stickerCats, ...chosen.filter((c) => !stickerCats.includes(c))]
              },
              chosen.length > 0 ? `"${target.name}" is now in: ${chosen.join(', ')}.` : `"${target.name}" is in no category.`
            )
          }}
        />
      )}

      {colorFrame && (
        <ColorFrameEditor
          initial={colorFrame === 'new' ? null : colorFrame}
          layout={layouts.find((l) => l.enabled) ?? layouts[0]}
          onClose={() => setColorFrame(null)}
          onSave={(t) => {
            const exists = content.customTemplates.some((x) => x.id === t.id)
            const list = exists ? content.customTemplates.map((x) => (x.id === t.id ? t : x)) : [...content.customTemplates, t]
            setColorFrame(null)
            void save({ ...content, customTemplates: list }, `Saved "${t.name}".`)
          }}
        />
      )}

      {catFor && (
        <CategoryPicker
          name={catFor.name}
          noun="frame"
          initial={categoriesOf(catFor)}
          categories={orderedCategories}
          onClose={() => setCatFor(null)}
          onSave={(chosen) => {
            const target = catFor
            setCatFor(null)
            void save(
              { ...content, templateCategories: { ...content.templateCategories, [target.id]: chosen } },
              `"${target.name}" is now in: ${chosen.join(', ')}.`
            )
          }}
        />
      )}

      {ask && (
        <Confirm
          title={ask.title}
          message={ask.message}
          yesLabel={ask.yes}
          danger
          onNo={() => setAsk(null)}
          onYes={async () => {
            const run = ask.run
            setAsk(null)
            await run()
          }}
        />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Choosing a frame's categories (it can be in several; + makes a new one)
// ---------------------------------------------------------------------------
function CategoryPicker(props: {
  name: string
  noun: 'frame' | 'sticker'
  initial: string[]
  allowNone?: boolean // a sticker may be in no category; a frame always keeps one
  categories: string[]
  onSave: (categories: string[]) => void
  onClose: () => void
}): React.JSX.Element {
  const [chosen, setChosen] = useState<string[]>(props.initial)
  const [created, setCreated] = useState<string[]>([]) // categories typed here, not saved yet
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')

  const all = [...props.categories, ...created.filter((c) => !props.categories.includes(c))]

  // Tap to switch a category on or off. A frame always keeps at least one.
  const toggle = (name: string): void =>
    setChosen((prev) =>
      prev.includes(name) ? (prev.length > 1 || props.allowNone ? prev.filter((x) => x !== name) : prev) : [...prev, name]
    )

  const addNew = (): void => {
    const name = text.trim().slice(0, 24)
    if (!name) return
    const existing = all.find((c) => c.toLowerCase() === name.toLowerCase())
    const finalName = existing ?? name
    if (!existing) setCreated((prev) => [...prev, name])
    setChosen((prev) => (prev.includes(finalName) ? prev : [...prev, finalName]))
    setText('')
    setAdding(false)
  }

  return (
    <Overlay zIndex={1700}>
      <div className="confirm" style={{ maxWidth: 1200 }}>
        <h2>Categories for “{props.name}”</h2>
        <p>Tap to put the {props.noun} in a category or take it out. A {props.noun} can be in several. Guests see it under each one.</p>
        <div className="cm-chips" style={{ justifyContent: 'center' }}>
          {all.map((c) => (
            <button key={c} className={`chip ${chosen.includes(c) ? 'on' : ''}`} onClick={() => toggle(c)}>
              {chosen.includes(c) ? '✓ ' : ''}
              {c}
            </button>
          ))}
          <button className="chip plus" onClick={() => setAdding(true)} aria-label="Add a new category">
            +
          </button>
        </div>
        {adding && (
          <div className="row" style={{ background: 'var(--bg)' }}>
            <div className="row-text">
              <div className="row-label">New category name</div>
            </div>
            <input
              className="text-input"
              value={text}
              maxLength={24}
              autoFocus
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addNew()}
            />
            <button className="chip" disabled={!text.trim()} onClick={addNew}>Add</button>
          </div>
        )}
        <div className="modal-buttons" style={{ justifyContent: 'center' }}>
          <Button label="Cancel" variant="secondary" onClick={props.onClose} />
          <Button label="Save" onClick={() => props.onSave(chosen)} />
        </div>
      </div>
    </Overlay>
  )
}

// ---------------------------------------------------------------------------
// Importing a frame
// ---------------------------------------------------------------------------
function FrameWizard(props: {
  layouts: LayoutConfig[]
  content: ContentFile
  onSave: (next: ContentFile, done?: string) => Promise<boolean>
  onGuide: (l: LayoutConfig) => Promise<void>
  onClose: () => void
  note: string
  setNote: (s: string) => void
}): React.JSX.Element {
  const { layouts, content, onSave, onGuide, onClose, note, setNote } = props
  const [layoutId, setLayoutId] = useState(layouts[0]?.id ?? '')
  const [picked, setPicked] = useState<{ file: string; bytes: ArrayBuffer; url: string } | null>(null)
  const [check, setCheck] = useState<{ ok: boolean; message: string } | null>(null)
  const [name, setName] = useState('')
  const [category, setCategory] = useState('My frames')
  const [busy, setBusy] = useState(false)

  const layout = layouts.find((l) => l.id === layoutId) ?? layouts[0]

  // Re-check whenever the picture or the chosen layout changes.
  useEffect(() => {
    if (!picked || !layout) return
    let alive = true
    checkFrame(picked.bytes, layout).then((r) => alive && setCheck(r))
    return () => {
      alive = false
    }
  }, [picked, layout])

  // Free the preview picture when it's replaced or the screen closes.
  useEffect(
    () => () => {
      if (picked) URL.revokeObjectURL(picked.url)
    },
    [picked]
  )

  const choose = async (): Promise<void> => {
    setNote('')
    try {
      const result = await window.api.contentPickPng()
      if (!result) return
      setCheck(null)
      setName(result.name.replace(/\.png$/i, '').replace(/[-_]+/g, ' ').slice(0, 40))
      setPicked({
        file: result.name,
        bytes: result.bytes,
        url: URL.createObjectURL(new Blob([result.bytes], { type: 'image/png' }))
      })
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    }
  }

  const add = async (): Promise<void> => {
    if (!picked || !check?.ok || !layout) return
    setBusy(true)
    try {
      const file = await window.api.contentStoreFrame(picked.bytes)
      const template: CustomTemplate = {
        id: `frame-${Math.random().toString(36).slice(2, 10)}`,
        name: name.trim() || 'My frame',
        layoutId: layout.id,
        file,
        backgroundColor: '#FFFFFF',
        slotColor: '#E8EFF9',
        textColor: '#0F2A5C',
        category: category.trim() || 'My frames'
      }
      if (await onSave({ ...content, customTemplates: [...content.customTemplates, template] }, `Added "${template.name}".`)) {
        onClose()
      }
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="cm-split">
      <div className="cm-form">
        <h2 className="group-title" style={{ marginTop: 0 }}>Import a frame</h2>

        <div className="row-label" style={{ marginBottom: 8 }}>1. Which layout is it for?</div>
        <div className="pick-list">
          {layouts.map((l) => (
            <button key={l.id} className={`pick ${l.id === layoutId ? 'selected' : ''}`} onClick={() => setLayoutId(l.id)}>
              {l.name} · {l.canvas.width}×{l.canvas.height} px
            </button>
          ))}
        </div>

        <div className="row">
          <div className="row-text">
            <div className="row-label">2. Get the guide image (optional)</div>
            <div className="row-hint">Design your frame on top of it, then delete the blue windows so they are see-through, and export as PNG</div>
          </div>
          <button className="chip" onClick={() => layout && onGuide(layout)}>Save guide image</button>
        </div>

        <div className="row">
          <div className="row-text">
            <div className="row-label">3. Choose your frame (PNG)</div>
            <div className="row-hint">{picked ? picked.file : 'No file chosen yet'}</div>
          </div>
          <button className="chip" onClick={choose}>Choose file…</button>
        </div>

        {picked && (
          <>
            <div className="row">
              <div className="row-text"><div className="row-label">4. Name</div></div>
              <input className="text-input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="row">
              <div className="row-text">
                <div className="row-label">5. Category</div>
                <div className="row-hint">You can add it to more categories afterwards (the ✎ button on the frame).</div>
              </div>
              <input className="text-input" value={category} maxLength={24} onChange={(e) => setCategory(e.target.value)} />
            </div>
          </>
        )}

        {check && <div className={`cm-check ${check.ok ? 'ok' : 'bad'}`}>{check.message}</div>}
        {note && <div className="notice">{note}</div>}

        <div className="admin-actions">
          <Button label="Cancel" variant="secondary" onClick={() => { setNote(''); onClose() }} />
          <Button label={busy ? 'Adding…' : 'Add frame'} disabled={!check?.ok || busy} onClick={add} />
        </div>
      </div>

      <div className="cm-preview">
        {picked && layout ? (
          <FramePreview layout={layout} url={picked.url} height={Math.min(560, Math.floor(620 / (layout.canvas.width / layout.canvas.height)))} />
        ) : (
          <div className="row-hint" style={{ fontSize: 26, marginTop: 120 }}>A preview of your frame appears here.</div>
        )}
      </div>
    </div>
  )
}