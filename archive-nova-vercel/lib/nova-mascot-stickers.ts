/**
 * Public, versioned vocabulary for built-in mascot reactions.
 * The comment body remains plain text; no image URL or HTML is accepted.
 * Unknown tokens stay ordinary comment text, including old client versions.
 */
export const MASCOT_STICKER_DURATION_MS=1000
export const MASCOT_STICKERS_ENABLED = process.env.NEXT_PUBLIC_NOVA_MASCOT_PREVIEW === 'true'

export const MASCOT_STICKERS = [
  {id: 'happy', label: 'Feliz'},
  {id: 'heart', label: 'Carinho'},
  {id: 'surprised', label: 'Surpreso'},
  {id: 'thinking', label: 'Pensativo'},
  {id: 'sad', label: 'Triste'},
  {id: 'angry', label: 'Bravo'},
] as const
export type MascotStickerId = typeof MASCOT_STICKERS[number]['id']
export type MascotStickerMode = 'still' | 'animated'
export type MascotSticker = {id: MascotStickerId; mode: MascotStickerMode; label: string}
const MODES = ['still', 'animated'] as const
const TOKEN_PREFIX = '[[nova-sticker:v1:'

/** A full-body token only. Never interpret arbitrary fragments in real comments. */
export function encodeMascotSticker(id: unknown, mode: unknown): string | null {
  const item = MASCOT_STICKERS.find(item => item.id === id)
  if (!item || !MODES.some(value => value === mode)) return null
  return TOKEN_PREFIX + item.id + ':' + mode + ']]'
}

export function parseMascotSticker(body: string): MascotSticker | null {
  // Exact string comparison includes the delimiters, case and version.
  if (body.length > 64 || !body.startsWith(TOKEN_PREFIX)) return null
  for (const item of MASCOT_STICKERS) {
    for (const mode of MODES) {
      if (body === encodeMascotSticker(item.id, mode)) return {id: item.id, mode, label: item.label}
    }
  }
  return null
}

/** No interpolation of arbitrary input into image paths, even at runtime. */
export function mascotStickerImage(id: unknown, animated = false): string | null {
  const item = MASCOT_STICKERS.find(item => item.id === id)
  return item ? '/nova-mascot/sticker-' + item.id + (animated ? '.webp' : '-poster.webp') : null
}
