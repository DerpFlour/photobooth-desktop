import { useRef } from 'react'
import { fileUrl } from '../config/assets'
import { labelFor } from '../config/label'
import { overlayFor } from '../config/templates'
import { LayoutConfig, TemplateConfig } from '../types'

type Props = {
  layout: LayoutConfig
  template?: TemplateConfig
  height: number // drawn this tall; width follows automatically
  photos?: (string | null)[] // optional photo addresses, one per slot
  // Used by the layout editor: the logos / titles can be dragged to a new place.
  selectedImage?: number | null
  onImageSelect?: (index: number) => void
  onImageMove?: (index: number, x: number, y: number) => void // x and y in % of the paper
}

// A miniature of a layout using the SAME slot data the final export will use.
// If the template has PNG artwork, it is drawn over the photos. Otherwise the
// layout's text is drawn, where and how the layout says.
export function LayoutPreview({ layout, template, height, photos, selectedImage, onImageSelect, onImageMove }: Props): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ i: number; sx: number; sy: number; x0: number; y0: number } | null>(null)
  const k = height / layout.canvas.height
  const width = layout.canvas.width * k
  const overlay = overlayFor(template, layout.id)
  const label = template && !overlay ? labelFor(layout, template) : null
  const radius = Math.max(0, (layout.cornerRadius ?? 14) * k)
  const borderPx = (layout.photoBorderWidth ?? 0) > 0 ? Math.max(1, (layout.photoBorderWidth ?? 0) * k) : 0

  return (
    <div ref={box} className="lp" style={{ width, height, background: template?.backgroundColor ?? '#fff' }}>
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

      {template?.border && template.border.width > 0 && !overlay && (
        <div
          style={{
            position: 'absolute', inset: 0, boxSizing: 'border-box', pointerEvents: 'none',
            border: `${Math.max(1, template.border.width * k)}px solid ${template.border.color}`
          }}
        />
      )}
      
      {/* The layout's own logos / titles (shown with strips, not on the plain layout screen) */}
      {template &&
        (layout.images ?? []).map((im, i) => (
          <img
            key={`${im.file}-${i}`}
            src={fileUrl(`frames/${im.file}`)}
            alt=""
            draggable={false}
            style={{
              position: 'absolute', left: `${im.x}%`, top: `${im.y}%`, width: `${im.size}%`,
              transform: `translate(-50%, -50%) rotate(${im.rotation}deg)`,
              pointerEvents: onImageMove ? 'auto' : 'none', cursor: onImageMove ? 'move' : 'default', touchAction: 'none',
              outline: onImageMove && selectedImage === i ? '3px dashed #2563c9' : 'none', outlineOffset: 3
            }}
            onPointerDown={
              onImageMove
                ? (e) => {
                    e.preventDefault()
                    e.currentTarget.setPointerCapture(e.pointerId)
                    drag.current = { i, sx: e.clientX, sy: e.clientY, x0: im.x, y0: im.y }
                    onImageSelect?.(i)
                  }
                : undefined
            }
            onPointerMove={
              onImageMove
                ? (e) => {
                    const d = drag.current
                    const rect = box.current?.getBoundingClientRect()
                    if (!d || d.i !== i || !rect) return
                    const x = Math.round(d.x0 + ((e.clientX - d.sx) / rect.width) * 100)
                    const y = Math.round(d.y0 + ((e.clientY - d.sy) / rect.height) * 100)
                    onImageMove(i, Math.min(150, Math.max(-50, x)), Math.min(150, Math.max(-50, y)))
                  }
                : undefined
            }
            onPointerUp={() => {
              drag.current = null
            }}
          />
        ))}
    </div>
  )
}