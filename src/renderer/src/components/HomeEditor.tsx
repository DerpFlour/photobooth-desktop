import { PRESET_SETTING_DEFAULTS } from '../config/presets'
import { useSettings } from '../state/settings'
import { ColorRow } from './ColorRow'
import { FontRow } from './FontRow'
import { HomePreview } from './HomeBlock'
import { NumberRow, TextRow, ToggleRow } from './SettingRows'

// The color the app is using now for something the admin has not changed.
const themeColor = (name: string, fallback: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback

const HOME_KEYS = [
  'homeNameFont', 'homeNameSize', 'homeNameColor', 'homeNameGap', 'homeRule',
  'homeInstrFont', 'homeInstrSize', 'homeInstrColor', 'homeInstrGap',
  'homeBtnFont', 'homeBtnSize', 'homeBtnColor', 'homeBtnGap',
  'homeGhostFont', 'homeGhostSize', 'homeGhostColor', 'homeOffsetY'
] as const

// Admin > Settings > Home screen: fonts, sizes, colors and spacing, with a live preview.
// What you set here is saved in the preset in use.
export function HomeEditor(): React.JSX.Element {
  const { settings: s, update } = useSettings()

  const resetAll = (): void => {
    const patch: Record<string, string | number | boolean> = {}
    for (const key of HOME_KEYS) patch[key] = PRESET_SETTING_DEFAULTS[key]
    void update(patch as Partial<AppSettings>)
  }

  return (
    <div className="cm-split">
      <div className="cm-form">
        <h2 className="group-title" style={{ marginTop: 0 }}>Text</h2>
        <TextRow label="Booth name" hint="The big title" value={s.brandName} placeholder="Click" onSave={(v) => update({ brandName: v || 'Click' })} />
        <TextRow label="Instructions" hint="The line under the title" value={s.brandInstructions} onSave={(v) => update({ brandInstructions: v })} />
        <TextRow label="Button text" hint="The big button" value={s.brandButton} placeholder="Take pictures" onSave={(v) => update({ brandButton: v || 'Take pictures' })} />

        <h2 className="group-title">Booth name</h2>
        <FontRow label="Font" hint="Any font installed on this computer" value={s.homeNameFont} onChange={(v) => update({ homeNameFont: v })} />
        <NumberRow label="Size" hint="0 = automatic (long names shrink to fit)" value={s.homeNameSize} min={0} max={400} step={10} unit=" px" onChange={(v) => update({ homeNameSize: v })} />
        <ColorRow
          label="Color"
          value={s.homeNameColor || themeColor('--primary-dark', '#0f2a5c')}
          onChange={(v) => update({ homeNameColor: v })}
          onReset={s.homeNameColor ? () => update({ homeNameColor: '' }) : undefined}
          resetLabel="Default"
        />
        <ToggleRow label="Show the line under the name" value={s.homeRule} onChange={(v) => update({ homeRule: v })} />
        <NumberRow label="Space between name and instructions" value={s.homeNameGap} min={0} max={300} step={5} unit=" px" onChange={(v) => update({ homeNameGap: v })} />

        <h2 className="group-title">Instructions</h2>
        <FontRow label="Font" value={s.homeInstrFont} onChange={(v) => update({ homeInstrFont: v })} />
        <NumberRow label="Size" value={s.homeInstrSize} min={20} max={120} step={2} unit=" px" onChange={(v) => update({ homeInstrSize: v })} />
        <ColorRow
          label="Color"
          value={s.homeInstrColor || themeColor('--muted', '#5b7aa0')}
          onChange={(v) => update({ homeInstrColor: v })}
          onReset={s.homeInstrColor ? () => update({ homeInstrColor: '' }) : undefined}
          resetLabel="Default"
        />
        <NumberRow label="Space between instructions and button" value={s.homeInstrGap} min={0} max={300} step={5} unit=" px" onChange={(v) => update({ homeInstrGap: v })} />

        <h2 className="group-title">Main button</h2>
        <FontRow label="Font" value={s.homeBtnFont} onChange={(v) => update({ homeBtnFont: v })} />
        <NumberRow label="Size" value={s.homeBtnSize} min={24} max={120} step={2} unit=" px" onChange={(v) => update({ homeBtnSize: v })} />
        <ColorRow
          label="Text color"
          value={s.homeBtnColor || '#ffffff'}
          onChange={(v) => update({ homeBtnColor: v })}
          onReset={s.homeBtnColor ? () => update({ homeBtnColor: '' }) : undefined}
          resetLabel="Default"
        />
        {s.showRecentOnHome && (
          <>
            <NumberRow label="Space between the buttons" value={s.homeBtnGap} min={0} max={300} step={5} unit=" px" onChange={(v) => update({ homeBtnGap: v })} />
            <h2 className="group-title">&quot;View recent sessions&quot; button</h2>
            <FontRow label="Font" value={s.homeGhostFont} onChange={(v) => update({ homeGhostFont: v })} />
            <NumberRow label="Size" value={s.homeGhostSize} min={18} max={80} step={2} unit=" px" onChange={(v) => update({ homeGhostSize: v })} />
            <ColorRow
              label="Text color"
              value={s.homeGhostColor || themeColor('--primary', '#2563c9')}
              onChange={(v) => update({ homeGhostColor: v })}
              onReset={s.homeGhostColor ? () => update({ homeGhostColor: '' }) : undefined}
              resetLabel="Default"
            />
          </>
        )}

        <h2 className="group-title">Placement</h2>
        <NumberRow label="Move everything up or down" hint="Negative = up, positive = down" value={s.homeOffsetY} min={-300} max={300} step={10} unit=" px" onChange={(v) => update({ homeOffsetY: v })} />
        <div className="row">
          <div className="row-text">
            <div className="row-label">Back to the standard look</div>
            <div className="row-hint">Resets the fonts, sizes, colors and spacing on this page (the text stays)</div>
          </div>
          <button className="chip" onClick={resetAll}>Reset</button>
        </div>
        <div className="row-hint" style={{ marginTop: 10, fontSize: 24 }}>
          These settings are saved in the preset in use (Content → Presets).
        </div>
      </div>

      <div className="cm-preview" style={{ width: 760 }}>
        <HomePreview settings={s} width={760} />
        <div className="row-hint" style={{ fontSize: 24, textAlign: 'center' }}>Live preview of the home screen (the side strips are not shown)</div>
      </div>
    </div>
  )
}