import { labelFor } from '../config/label'
import { overlayFor } from '../config/templates'
import { LayoutConfig, TemplateConfig } from '../types'

type Props = {
  layout: LayoutConfig
  template?: TemplateConfig
  height: number // drawn this tall; width follows automatically
  photos?: (string | null)[] // optional photo addresses, one per slot
}

// A miniature of a layout using the SAME slot data the final export will use.
// If the template has PNG artwork, it is drawn over the photos. Otherwise the
// layout's text is drawn, where and how the layout says.
export function LayoutPreview({ layout, template, height, photos }: Props): React.JSX.Element {
  const k = height / layout.canvas.height
  const width = layout.canvas.width * k
  const overlay = overlayFor(template, layout.id)
  const label = template && !overlay ? labelFor(layout, template) : null
  const radius = Math.max(0, (layout.cornerRadius ?? 14) * k)
  const borderPx = (layout.photoBorderWidth ?? 0) > 0 ? Math.max(1, (layout.photoBorderWidth ?? 0) * k) : 0

  return (
    <div className="lp" style={{ width, height, background: template?.backgroundColor ?? '#fff' }}>
      {layout.slots.map((s, i) => {
        const url = photos?.[i]
        return (
          <div
            key={i}
            className="lp-slot"
            style={{
              left: s.x * k, top: s.y * k, width: s.width * k, height: s.height * k,
              background: template?.slotColor ?? layout.boxColor ?? '#2563c9', borderRadius: radius,
              color: template?.textColor ?? '#ffffff', fontSize: Math.max(12, 70 * k)
            }}
          >
            {url ? <img src={url} alt="" draggable={false} /> : <span style={{ opacity: 0.85 }}>{i + 1}</span>}
            {borderPx > 0 && (
              <div className="lp-border" style={{ border: `${borderPx}px solid ${layout.photoBorderColor ?? '#ffffff'}`, borderRadius: radius }} />
            )}
          </div>
        )
      })}
      {overlay ? (
        <img className="lp-frame" src={overlay} alt="" draggable={false} />
      ) : (
        label &&
        template && (
          <div
            className="lp-footer"
            style={{
              color: label.color ?? template.textColor,
              top: label.centerY * k,
              transform: 'translateY(-50%)',
              fontFamily: `"${label.family}", "Segoe UI", sans-serif`,
              fontSize: Math.max(5, label.size * k),
              fontWeight: label.bold ? 700 : 400,
              whiteSpace: 'nowrap',
              overflow: 'hidden'
            }}
          >
            {label.text}
          </div>
        )
      )}
    </div>
  )
}