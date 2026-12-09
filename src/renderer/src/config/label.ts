import { LayoutConfig, TemplateConfig } from '../types'

export type Label = { text: string; family: string; size: number; bold: boolean; centerY: number; color?: string }

// The text written on a strip (when its template has no frame picture).
// A layout built in the admin brings its own text, font and position; the
// built-in layouts use the template's text, as before.

export function labelFor(layout: LayoutConfig, template: TemplateConfig): Label | null {
  const own = layout.label

  // Get the label text, using an empty string if neither source has a value.
  const text = own?.text ?? template.footerText ?? ''

  // Don't create a label if the text is empty.
  if (!text.trim()) return null

  const centerY =
    own?.position === 'top'
      ? (layout.header ?? 40) / 2
      : layout.canvas.height - (layout.footer ?? 110) / 2

  return {
    text,
    family: own?.family ?? 'Segoe UI',
    size: own?.size ?? 44,
    bold: own?.bold ?? true,
    color: own?.color,
    centerY
  }
}

// The canvas font for a label (scale it when drawing smaller previews).
export const fontCss = (label: Label, scale = 1): string =>
  `${label.bold ? 'bold ' : ''}${label.size * scale}px "${label.family}", "Segoe UI", sans-serif`