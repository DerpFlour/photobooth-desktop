import { useEffect, useRef, useState } from 'react'
import { applyTheme, parseThemeCustom, THEME_COLORS, themeVars } from '../theme'
import { useSettings } from '../state/settings'
import { ColorRow } from './ColorRow'

// Admin > Settings: change every brand color of the booth, with a way back to the theme's own colors.
export function ThemeColors(): React.JSX.Element {
  const { settings, update } = useSettings()
  const preset = themeVars(settings.theme)
  const [custom, setCustom] = useState<Record<string, string>>(() => parseThemeCustom(settings.themeCustom))
  const timer = useRef<number | undefined>(undefined)

  // Stay in step if the saved colors change (for example after a reset).
  useEffect(() => {
    setCustom(parseThemeCustom(settings.themeCustom))
  }, [settings.themeCustom])

  // Shows the new color at once; saves a moment after the last change.
  const commit = (next: Record<string, string>): void => {
    setCustom(next)
    const json = Object.keys(next).length > 0 ? JSON.stringify(next) : ''
    applyTheme(settings.theme, json)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void update({ themeCustom: json }), 400)
  }

  const changed = Object.keys(custom).length

  return (
    <>
      <div className="row">
        <div className="row-text">
          <div className="row-label">Theme colors</div>
          <div className="row-hint">
            Change any color of the booth. They show at once. "Default" puts one back to the color theme above.
          </div>
        </div>
        <button className="chip" disabled={changed === 0} onClick={() => commit({})}>
          Reset all to default
        </button>
      </div>
      {THEME_COLORS.map((c) => (
        <ColorRow
          key={c.name}
          label={c.label}
          hint={c.hint}
          value={custom[c.name] ?? preset[c.name]}
          onChange={(v) => commit({ ...custom, [c.name]: v })}
          resetLabel="Default"
          onReset={custom[c.name] ? () => commit(Object.fromEntries(Object.entries(custom).filter(([k]) => k !== c.name))) : undefined}
        />
      ))}
    </>
  )
}