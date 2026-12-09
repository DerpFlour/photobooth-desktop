import { useEffect, useState } from 'react'
import { Button } from './Button'
import { Overlay } from './Overlay'

// Font names the app can save safely (letters, numbers, spaces and . _ & ( ) + -).
export const FONT_NAME = /^[\p{L}\p{N} ._&()+-]{1,60}$/u

// Used only if Windows cannot give the list of installed fonts.
const FALLBACK = [
  'Segoe UI', 'Segoe UI Light', 'Arial', 'Verdana', 'Trebuchet MS', 'Georgia',
  'Times New Roman', 'Palatino Linotype', 'Courier New', 'Comic Sans MS', 'Brush Script MT', 'Impact'
]

let cache: string[] | null = null
async function loadFonts(): Promise<string[]> {
  if (cache) return cache
  let list: string[] = []
  try {
    list = (await window.api.listFonts()).filter((f) => FONT_NAME.test(f))
  } catch (e) {
    console.error('[fonts] could not load the list', e)
  }
  cache = list.length > 0 ? list : FALLBACK
  return cache
}

// Pick any font installed on this computer. Every name is written in its own font.
export function FontPicker(props: { current: string; onPick: (font: string) => void; onClose: () => void }): React.JSX.Element {
  const [fonts, setFonts] = useState<string[] | null>(cache)
  const [query, setQuery] = useState('')

  useEffect(() => {
    let alive = true
    void loadFonts().then((list) => alive && setFonts(list))
    return () => {
      alive = false
    }
  }, [])

  const shown = (fonts ?? []).filter((f) => f.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <Overlay zIndex={1800}>
      <div className="confirm" style={{ maxWidth: 1100, width: 1100 }}>
        <h2>Choose a font</h2>
        <input
          className="text-input"
          style={{ width: '100%', boxSizing: 'border-box' }}
          placeholder="Search fonts"
          value={query}
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
        />
        <div style={{ maxHeight: 520, overflowY: 'auto', margin: '16px 0', textAlign: 'left' }}>
          {fonts === null && <div className="row-hint" style={{ padding: 20 }}>Loading the fonts on this computer…</div>}
          {fonts !== null && shown.length === 0 && <div className="row-hint" style={{ padding: 20 }}>No font matches.</div>}
          {shown.map((f) => (
            <button
              key={f}
              onClick={() => props.onPick(f)}
              style={{
                display: 'block', width: '100%', textAlign: 'left', padding: '10px 22px', margin: '4px 0',
                borderRadius: 16, fontSize: 36, color: 'var(--text)', background: f === props.current ? 'var(--bg)' : '#fff',
                border: `4px solid ${f === props.current ? 'var(--primary)' : 'transparent'}`,
                fontFamily: `"${f}", "Segoe UI", sans-serif`
              }}
            >
              {f}
            </button>
          ))}
        </div>
        <div className="modal-buttons" style={{ justifyContent: 'center' }}>
          <Button label="Cancel" variant="secondary" onClick={props.onClose} />
        </div>
      </div>
    </Overlay>
  )
}