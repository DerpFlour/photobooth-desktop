import { useState } from 'react'
import { blendColors, readableOn } from '../config/templates'
import { LayoutConfig, TemplateConfig } from '../types'
import { Button } from './Button'
import { ColorRow } from './ColorRow'
import { LayoutPreview } from './LayoutPreview'
import { Overlay } from './Overlay'
import { NumberRow, ToggleRow } from './SettingRows'

// Create or edit a universal color frame: a frame without a picture, for every
// layout. It only has a color, text color and an optional border.
export function ColorFrameEditor(props: {
  initial: CustomTemplate | null // null = a new one
  layout: LayoutConfig | undefined // shown in the live preview
  onSave: (t: CustomTemplate) => void
  onClose: () => void
}): React.JSX.Element {
  const { initial } = props
  const [name, setName] = useState(initial?.name ?? 'My color')
  const [category, setCategory] = useState(initial?.category ?? 'My frames')
  const [color, setColor] = useState(initial?.backgroundColor ?? '#ffffff')
  const [textColor, setTextColor] = useState<string | undefined>(initial ? initial.textColor : undefined) // undefined = automatic
  const [footerText, setFooterText] = useState(initial?.footerText ?? '')
  const [borderOn, setBorderOn] = useState((initial?.borderWidth ?? 0) > 0)
  const [borderWidth, setBorderWidth] = useState(initial?.borderWidth ?? 16)
  const [borderColor, setBorderColor] = useState(initial?.borderColor ?? '#0f2a5c')

  const text = textColor ?? readableOn(color)
  const preview: TemplateConfig = {
    id: 'preview', name, layoutIds: 'all', backgroundColor: color, slotColor: blendColors(color, text, 0.12), textColor: text,
    footerText: footerText.trim(), border: borderOn ? { width: borderWidth, color: borderColor } : undefined
  }
  const previewHeight = props.layout ? Math.min(460, Math.floor(560 / (props.layout.canvas.width / props.layout.canvas.height))) : 400

  const save = (): void =>
    props.onSave({
      id: initial?.id ?? `frame-${Math.random().toString(16).slice(2, 10)}`,
      name: name.trim() || 'My color',
      category: category.trim() || 'My frames',
      layoutId: 'all',
      file: '',
      backgroundColor: color,
      slotColor: preview.slotColor,
      textColor: text,
      footerText: footerText.trim(),
      ...(borderOn ? { borderWidth: borderWidth, borderColor } : {})
    })

  return (
    <Overlay zIndex={1700}>
      <div className="confirm" style={{ maxWidth: 1600, width: 1600, maxHeight: 980, display: 'flex', flexDirection: 'column', textAlign: 'left', overflow: 'hidden' }}>
        <h2 style={{ textAlign: 'center', flexShrink: 0 }}>{initial ? 'Edit color frame' : 'New color frame (for every layout)'}</h2>
        {/* This part scrolls, so the buttons below always stay on the screen */}
        <div style={{ display: 'flex', gap: 48, alignItems: 'flex-start', flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: 8 }}>
          <div style={{ minWidth: 580, display: 'flex', justifyContent: 'center' }}>
            {props.layout && <LayoutPreview layout={props.layout} template={preview} height={previewHeight} />}
          </div>
          <div style={{ flex: 1 }}>
            <div className="row">
              <div className="row-text"><div className="row-label">Name</div></div>
              <input className="text-input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            </div>
            {!initial && (
              <div className="row">
                <div className="row-text">
                  <div className="row-label">Group</div>
                  <div className="row-hint">The category it appears under on the guest screen</div>
                </div>
                <input className="text-input" value={category} maxLength={24} onChange={(e) => setCategory(e.target.value)} />
              </div>
            )}
            <ColorRow label="Frame color" value={color} onChange={setColor} />
            <ColorRow
              label="Text color"
              hint={textColor ? undefined : 'Automatic: black or white, whichever reads best'}
              value={text}
              onChange={setTextColor}
              resetLabel="Automatic"
              onReset={textColor ? () => setTextColor(undefined) : undefined}
            />
            <div className="row">
              <div className="row-text">
                <div className="row-label">Text</div>
                <div className="row-hint">Only for layouts that have no text of their own</div>
              </div>
              <input className="text-input" value={footerText} maxLength={60} onChange={(e) => setFooterText(e.target.value)} />
            </div>
            <ToggleRow label="Border" hint="A colored border around the whole strip" value={borderOn} onChange={setBorderOn} />
            {borderOn && (
              <>
                <NumberRow label="Border width" value={borderWidth} min={2} max={80} step={2} unit=" px" onChange={setBorderWidth} />
                <ColorRow label="Border color" value={borderColor} onChange={setBorderColor} />
              </>
            )}
          </div>
        </div>
        <div className="modal-buttons" style={{ justifyContent: 'center', flexShrink: 0 }}>
          <Button label="Cancel" variant="secondary" onClick={props.onClose} />
          <Button label="Save frame" onClick={save} />
        </div>
      </div>
    </Overlay>
  )
}