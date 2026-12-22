import { useState } from 'react'
import { FontPicker } from './FontPicker'

// A row to pick any font installed on this computer ("Default" = the app's own font).
export function FontRow(props: { label: string; hint?: string; value: string; onChange: (font: string) => void }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className="row">
        <div className="row-text">
          <div className="row-label">{props.label}</div>
          {props.hint && <div className="row-hint">{props.hint}</div>}
        </div>
        <button className="chip" style={props.value ? { fontFamily: `"${props.value}", "Segoe UI", sans-serif` } : undefined} onClick={() => setOpen(true)}>
          {props.value || 'Default font'} ✎
        </button>
        {props.value && <button className="chip" onClick={() => props.onChange('')}>Default</button>}
      </div>
      {open && (
        <FontPicker
          current={props.value}
          onClose={() => setOpen(false)}
          onPick={(f) => {
            props.onChange(f)
            setOpen(false)
          }}
        />
      )}
    </>
  )
}