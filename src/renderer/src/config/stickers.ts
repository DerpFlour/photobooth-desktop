import { getContent } from '../state/content'
import { StickerDef } from '../types'

// Stickers are drawn this many canvas units wide (at scale 1).
export const STICKER_BASE = 150

// To add a sticker: put a transparent PNG in assets/stickers and add a line.
export const STICKERS: StickerDef[] = [
  { id: 'heart-pink', name: 'Pink heart', file: 'heart-pink.png' },
  { id: 'heart-red', name: 'Red heart', file: 'heart-red.png' },
  { id: 'star', name: 'Star', file: 'star.png' },
  { id: 'sparkle', name: 'Sparkle', file: 'sparkle.png' },
  { id: 'sparkles', name: 'Sparkles', file: 'sparkles.png' },
  { id: 'flower', name: 'Flower', file: 'flower.png' },
  { id: 'smiley', name: 'Smiley', file: 'smiley.png' },
  { id: 'cloud', name: 'Cloud', file: 'cloud.png' },
  { id: 'rainbow', name: 'Rainbow', file: 'rainbow.png' },
  { id: 'bow', name: 'Bow', file: 'bow.png' },
  { id: 'crown', name: 'Crown', file: 'crown.png' },
  { id: 'cherries', name: 'Cherries', file: 'cherries.png' }
]

export const getStickerById = (id: string): StickerDef | undefined => STICKERS.find((s) => s.id === id)



// ---------------------------------------------------------------------------
// Sticker categories (set by the admin)
// ---------------------------------------------------------------------------

// The categories a sticker is in (none = it only shows under "All").
export const stickerCategoriesOf = (id: string, content: ContentFile = getContent()): string[] =>
  content.stickerCategories[id] ?? []

// Every sticker category, in the admin's order. Includes empty and hidden ones.
export function allStickerCategories(content: ContentFile = getContent()): string[] {
  const used = Object.values(content.stickerCategories).flat()
  return Array.from(new Set([...content.stickerCategoryList, ...used]))
}

// The category buttons a guest sees: not hidden, and with at least one sticker.
export function guestStickerCategories(content: ContentFile = getContent()): string[] {
  return allStickerCategories(content).filter(
    (c) => !content.stickerCategoryHidden.includes(c) && STICKERS.some((s) => stickerCategoriesOf(s.id, content).includes(c))
  )
}

// The stickers a guest sees under a category ('All' = every sticker that is not
// only in hidden categories).
export function guestStickers(category: string, content: ContentFile = getContent()): StickerDef[] {
  const hidden = content.stickerCategoryHidden
  return STICKERS.filter((s) => {
    const cats = stickerCategoriesOf(s.id, content)
    if (category !== 'All') return cats.includes(category) && !hidden.includes(category)
    return cats.length === 0 || cats.some((c) => !hidden.includes(c))
  })
}