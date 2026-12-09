// A row with a color picker. "Reset" (optional) puts the default color back.
export function ColorRow(props: {
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
  resetLabel?: string
  onReset?: () => void
}): React.JSX.Element {
  return (
    <div className="row">
      <div className="row-text">
        <div className="row-label">{props.label}</div>
        {props.hint && <div className="row-hint">{props.hint}</div>}
      </div>
      <input
        type="color"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        style={{ width: 110, height: 64, border: '4px solid var(--border)', borderRadius: 14, padding: 2, background: '#fff' }}
      />
      {props.onReset && (
        <button className="chip" onClick={props.onReset}>
          {props.resetLabel ?? 'Reset'}
        </button>
      )}
    </div>
  )
}