/**
 * Public, versioned vocabulary for built-in mascot reactions.
 * The comment body remains plain text; no image URL or HTML is accepted.
 * Unknown tokens stay ordinary comment text, including old client versions.
 */
export const MASCOT_STICKER_DURATION_MS=1000
export const MASCOT_BODY_STICKER_DURATION_MS=1600
export const MASCOT_STICKERS_ENABLED = process.env.NEXT_PUBLIC_NOVA_MASCOT_PREVIEW === 'true'

/** Six head expressions are the only inline Nova emoji IDs. */
export const MASCOT_STICKERS = [
  {id: 'happy', label: 'Feliz'},
  {id: 'heart', label: 'Carinho'},
  {id: 'surprised', label: 'Surpreso'},
  {id: 'thinking', label: 'Pensativo'},
  {id: 'sad', label: 'Triste'},
  {id: 'angry', label: 'Bravo'},
] as const
/** Full-body reactions reuse the local visitor clips, not external GIFs. */
export const MASCOT_BODY_STICKERS=[
  {id:'body-wave', label:'Acenando', asset:'visit-wave'},
  {id:'body-bow', label:'Agradecendo', asset:'visit-bow'},
  {id:'body-jump', label:'Pulando', asset:'visit-jump'},
  {id:'body-delight', label:'Festa', asset:'visit-delight'},
  {id:'body-read', label:'Lendo', asset:'visit-read-context'},
  {id:'body-run', label:'Correndo', asset:'visit-run-circle'},
  {id:'body-sleepy', label:'Sonolento', asset:'visit-sleepy'},
  {id:'body-retrieve', label:'Buscando um livro', asset:'visit-retrieve'},
  {id:'body-writing', label:'Escrevendo', asset:'visit-writing-note'},
] as const
export const MASCOT_COMMENT_STICKERS=[...MASCOT_STICKERS,...MASCOT_BODY_STICKERS] as const
export type MascotHeadStickerId = typeof MASCOT_STICKERS[number]['id']
export type MascotStickerId = typeof MASCOT_COMMENT_STICKERS[number]['id']
export type MascotStickerMode = 'still' | 'animated'
export type MascotSticker = {id: MascotStickerId; mode: MascotStickerMode; label: string}
const MODES = ['still', 'animated'] as const
const TOKEN_PREFIX = '[[nova-sticker:v1:'

/** A whole-comment token only. Never interpret arbitrary fragments. */
export function encodeMascotSticker(id: unknown, mode: unknown): string | null {
  const item = MASCOT_COMMENT_STICKERS.find(item => item.id === id)
  if (!item || !MODES.some(value => value === mode)) return null
  return TOKEN_PREFIX + item.id + ':' + mode + ']]'
}

export function parseMascotSticker(body: string): MascotSticker | null {
  // Exact string comparison includes the delimiters, case and version.
  if (body.length > 64 || !body.startsWith(TOKEN_PREFIX)) return null
  for (const item of MASCOT_COMMENT_STICKERS) {
    for (const mode of MODES) {
      if (body === encodeMascotSticker(item.id, mode)) return {id: item.id, mode, label: item.label}
    }
  }
  return null
}

/** No interpolation of arbitrary input into image paths, even at runtime. */
export function mascotStickerImage(id: unknown, animated = false): string | null {
  const item = MASCOT_COMMENT_STICKERS.find(item => item.id === id)
  if(!item)return null
  const stem='asset' in item?item.asset:'sticker-'+item.id
  return '/nova-mascot/'+stem+(animated?'.webp':'-poster.webp')
}
export function mascotStickerDuration(id:MascotStickerId){
  return MASCOT_BODY_STICKERS.some(item=>item.id===id)?MASCOT_BODY_STICKER_DURATION_MS:MASCOT_STICKER_DURATION_MS
}
