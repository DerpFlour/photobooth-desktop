import { useState } from 'react'
import { emptyPresetData, presetSettingsPatch, snapshotPreset, withPresetContent } from '../config/presets'
import { useSettings } from '../state/settings'
import { Button } from './Button'
import { Overlay } from './Overlay'

// Admin > Content > Presets: one saved setup per event.
export function PresetsPanel(props: {
  content: ContentFile
  save: (next: ContentFile, done?: string) => Promise<boolean>
}): React.JSX.Element {
  const { content, save } = props
  const { settings, update } = useSettings()
  const [dialog, setDialog] = useState<null | { mode: 'new' } | { mode: 'rename'; id: string }>(null)
  const [name, setName] = useState('')
  const [from, setFrom] = useState<'default' | 'copy'>('copy')
  const [armed, setArmed] = useState<string | null>(null) // a delete waiting for a second tap

  // Put a preset into use: save what is in use into the current one, then load the other.
  const useThis = async (id: string, presets: LayoutPreset[] = content.presets, base: ContentFile = content): Promise<void> => {
    const target = presets.find((p) => p.id === id)
    if (!target) return
    const leaving = base.activePreset
    const saved = presets.map((p) => (p.id === leaving ? { ...p, data: snapshotPreset(base, settings) } : p))
    const loaded = saved.find((p) => p.id === id) ?? target
    const ok = await save(withPresetContent(base, id, loaded.data, saved), `Now using "${target.name}".`)
    if (ok) await update(presetSettingsPatch(loaded.data))
  }

  const create = async (): Promise<void> => {
    const title = name.trim().slice(0, 30)
    if (!title) return
    const id = `p${Math.random().toString(36).slice(2, 8)}`
    const data = from === 'copy' ? snapshotPreset(content, settings) : emptyPresetData()
    setDialog(null)
    await useThis(id, [...content.presets, { id, name: title, data }])
  }

  const rename = async (id: string): Promise<void> => {
    const title = name.trim().slice(0, 30)
    setDialog(null)
    if (title) await save({ ...content, presets: content.presets.map((p) => (p.id === id ? { ...p, name: title } : p)) }, `Renamed to "${title}".`)
  }

  const remove = async (p: LayoutPreset): Promise<void> => {
    if (armed !== p.id) {
      setArmed(p.id)
      window.setTimeout(() => setArmed((a) => (a === p.id ? null : a)), 4000)
      return
    }
    setArmed(null)
    await save({ ...content, presets: content.presets.filter((x) => x.id !== p.id) }, `Deleted "${p.name}".`)
  }

  return (
    <>
      <h2 className="group-title" style={{ marginTop: 0 }}>Presets</h2>
      <div className="row-hint" style={{ marginBottom: 12, fontSize: 24 }}>
        A preset is a saved setup for one event: its layout looks, prices, which layouts and frames are on, home screen text, colors, loading screen and payment options. The shapes of the layouts are shared by every preset.
      </div>
      {content.presets.map((p) => {
        const active = p.id === content.activePreset
        return (
          <div className="row" key={p.id}>
            <div className="row-text">
              <div className="row-label">{p.name}</div>
              <div className="row-hint">{active ? 'In use now. Changes you make go into this preset.' : 'Saved'}</div>
            </div>
            {active ? <span className="pay-badge ok">In use</span> : <button className="chip" onClick={() => useThis(p.id)}>Use this preset</button>}
            <button className="chip" onClick={() => { setName(p.name); setDialog({ mode: 'rename', id: p.id }) }}>Rename</button>
            {!active && content.presets.length > 1 && (
              <button className="chip danger" onClick={() => remove(p)}>{armed === p.id ? 'Tap again to delete' : 'Delete'}</button>
            )}
          </div>
        )
      })}
      <div className="row">
        <div className="row-text">
          <div className="row-label">New preset</div>
          <div className="row-hint">For another event, or the same event on another day</div>
        </div>
        <button className="chip" onClick={() => { setName(''); setFrom('copy'); setDialog({ mode: 'new' }) }}>＋ New preset</button>
      </div>

      {dialog && (
        <Overlay zIndex={1700}>
          <div className="confirm" style={{ maxWidth: 900, width: 900 }}>
            <h2>{dialog.mode === 'new' ? 'New preset' : 'Rename preset'}</h2>
            <input
              className="text-input"
              style={{ width: '100%', boxSizing: 'border-box' }}
              placeholder="Event name, for example Christmas Banquet 2026"
              value={name}
              maxLength={30}
              autoFocus
              onChange={(e) => setName(e.target.value)}
            />
            {dialog.mode === 'new' && (
              <>
                <div className="row-label" style={{ margin: '20px 0 8px' }}>Start from</div>
                <div className="cm-chips" style={{ justifyContent: 'center' }}>
                  <button className={`chip ${from === 'copy' ? 'on' : ''}`} onClick={() => setFrom('copy')}>A copy of the preset in use</button>
                  <button className={`chip ${from === 'default' ? 'on' : ''}`} onClick={() => setFrom('default')}>Default (empty)</button>
                </div>
              </>
            )}
            <div className="modal-buttons" style={{ justifyContent: 'center', marginTop: 20 }}>
              <Button label="Cancel" variant="secondary" onClick={() => setDialog(null)} />
              <Button
                label={dialog.mode === 'new' ? 'Create and use' : 'Save name'}
                disabled={!name.trim()}
                onClick={() => (dialog.mode === 'new' ? create() : rename(dialog.id))}
              />
            </div>
          </div>
        </Overlay>
      )}
    </>
  )
}