import {MASCOT_STICKERS, type MascotHeadStickerId} from './nova-mascot-stickers.ts'

/**
 * Inline custom emoji are plain-text shortcodes, with a finite local vocabulary.
 * Stand-alone sticker tokens are handled independently and remain compatible.
 */
export const MASCOT_EMOJI_LIMIT=20
export const COMMENT_LENGTH_LIMIT=10000
const EMOJI_SLUGS: Record<MascotHeadStickerId,string> = {
  happy:'feliz',heart:'carinho',surprised:'surpreso',thinking:'pensativo',sad:'triste',angry:'bravo',
}
export type CommentEmojiCategory='nova'|'faces'|'gestures'|'hearts'|'books'|'nature'
export const COMMENT_EMOJI_CATEGORIES: ReadonlyArray<{id:CommentEmojiCategory;label:string}>=[
  {id:'nova',label:'Nova'}, {id:'faces',label:'Rostos'}, {id:'gestures',label:'Gestos'},
  {id:'hearts',label:'Corações'}, {id:'books',label:'Livros e objetos'}, {id:'nature',label:'Natureza'},
]
export type CommentEmoji = {kind:'nova';id:MascotHeadStickerId;label:string;value:string;category:'nova'} |
  {kind:'unicode';label:string;value:string;category:Exclude<CommentEmojiCategory,'nova'>}
export function mascotEmojiToken(id:unknown) {
  const match=MASCOT_STICKERS.find(item=>item.id===id)
  return match ? ':nova_'+EMOJI_SLUGS[match.id]+':' : null
}
const novaItems:CommentEmoji[]=MASCOT_STICKERS.map(item=>({
  kind:'nova',id:item.id,label:'Nova '+item.label,value:mascotEmojiToken(item.id)!,category:'nova',
}))
function unicode(category:Exclude<CommentEmojiCategory,'nova'>, pairs:ReadonlyArray<readonly [string,string]>):CommentEmoji[]{
  return pairs.map(([value,label])=>({kind:'unicode',value,label,category}))
}
export const COMMENT_EMOJIS:ReadonlyArray<CommentEmoji>=[
  ...novaItems,
  ...unicode('faces',[
    ['😀','Sorriso'],['😄','Muito feliz'],['😂','Lágrimas de alegria'],['🤣','Rindo muito'],['😊','Sorriso tímido'],['😍','Apaixonado'],
    ['🥹','Emocionado'],['🥰','Carinho'],['😎','Óculos escuros'],['🤔','Pensando'],['😮','Surpresa'],['😴','Com sono'],
    ['😭','Chorando'],['😢','Triste'],['😤','Irritado'],['😅','Riso nervoso'],['😱','Susto'],['🥳','Festa'],
    ['🙃','De ponta cabeça'],['😇','Anjo'],['😏','Sorriso malicioso'],['😬','Nervoso'],['🤭','Risada discreta'],['🥺','Olhar pidão'],
  ]),
  ...unicode('gestures',[
    ['👍','Gostei'],['👎','Não gostei'],['👏','Aplausos'],['🙌','Celebração'],['🤝','Aperto de mãos'],['🙏','Agradecimento'],
    ['👀','Observando'],['💪','Força'],['👋','Aceno'],['✌️','Paz e vitória'],['🫶','Mãos em coração'],
    ['👌','Tudo certo'],['👍🏽','Gostei pele média'],['👋🏿','Aceno pele escura'],['👨‍👩‍👧‍👦','Família'],['🔥','Incrível'],['💯','Cem por cento'],['🎉','Parabéns'],
  ]),
  ...unicode('hearts',[
    ['❤️','Coração vermelho'],['🩷','Coração rosa'],['💜','Coração roxo'],['💙','Coração azul'],['💚','Coração verde'],['💛','Coração amarelo'],
    ['🖤','Coração preto'],['🤍','Coração branco'],['🤎','Coração marrom'],['💔','Coração partido'],['💕','Dois corações'],['💖','Coração brilhante'],['💝','Presente de coração'],
  ]),
  ...unicode('books',[
    ['📚','Livros'],['📖','Livro aberto'],['📕','Livro vermelho'],['📝','Anotação'],['✍️','Escrevendo'],['🖋️','Caneta'],
    ['💡','Ideia'],['☕','Café'],['🎨','Arte'],['🎧','Fones de ouvido'],['🔖','Marcador'],['🎁','Presente'],
  ]),
  ...unicode('nature',[
    ['⭐','Estrela'],['✨','Brilhos'],['🌙','Lua'],['☀️','Sol'],['🌸','Flor de cerejeira'],['🌻','Girassol'],
    ['🌿','Folhas'],['🌈','Arco-íris'],['🌊','Onda'],['🦋','Borboleta'],['🐱','Gato'],['🍄','Cogumelo'],
  ]),
]
const TOKEN_MAP=new Map(novaItems.flatMap(item=>item.kind==='nova'?[[item.value,item] as const]:[]))
export type InlineCommentPart={kind:'text';text:string}|{kind:'nova';id:MascotHeadStickerId;label:string;token:string}

/** Render no more than 20 exact tokens; everything else remains untouched text. */
export function splitCommentEmojis(body:string):InlineCommentPart[]{
  if(!body.includes(':nova_')) return [{kind:'text',text:body}]
  const result:InlineCommentPart[]=[]
  let end=0,count=0
  // The match is intentionally bounded; only exact tokens in TOKEN_MAP render.
  for(const match of body.matchAll(/:nova_[a-z]{1,16}:/g)){
    const item=TOKEN_MAP.get(match[0])
    if(!item || match.index===undefined || count>=MASCOT_EMOJI_LIMIT)continue
    if(match.index>end)result.push({kind:'text',text:body.slice(end,match.index)})
    result.push({kind:'nova',id:item.id,label:item.label,token:match[0]})
    end=match.index+match[0].length
    count++
    if(count===MASCOT_EMOJI_LIMIT)break
  }
  if(end<body.length||!result.length)result.push({kind:'text',text:body.slice(end)})
  return result
}
export function normalizeEmojiSearch(value:string){
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
}
export function findCommentEmojis(category:CommentEmojiCategory,query:string,mascotEnabled:boolean){
  const normalized=normalizeEmojiSearch(query.slice(0,80))
  return COMMENT_EMOJIS.filter(item=>(mascotEnabled||item.kind==='unicode')&&
    (normalized ? normalizeEmojiSearch(item.label+' '+item.value).includes(normalized) : item.category===category))
}
/**
 * Selections normally come from the native input at grapheme boundaries.
 * Align a programmatic selection too, so a surrogate, skin tone or ZWJ
 * family is never torn apart. For older engines without Intl.Segmenter, a
 * conservative fallback rejects potentially ambiguous interior selections.
 */
function boundaryAtOrBefore(boundaries:number[],value:number){
  for(let index=boundaries.length-1;index>=0;index--)if(boundaries[index]<=value)return boundaries[index]
  return 0
}
function alignEmojiSelection(body:string,from:number,to:number):{from:number;to:number}|null{
  if(typeof Intl.Segmenter==='function'){
    const boundaries=[0,...Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(body),part=>part.index+part.segment.length)]
    const after=(value:number)=>boundaries.find(boundary=>boundary>=value)??body.length
    if(from===to){const caret=after(from);return {from:caret,to:caret}}
    const start=boundaryAtOrBefore(boundaries,from)
    return {from:start,to:after(to)}
  }
  // Keep simple Unicode code points intact when grapheme segmentation is
  // unavailable. Don't alter text containing joiners/marks/emoji modifiers
  // at uncertain interior boundaries on an older browser.
  const risky=/[\u200d\ufe0e\ufe0f\p{Mark}\p{Emoji_Modifier}\p{Regional_Indicator}]/u.test(body)
  if(risky&&[from,to].some(index=>index!==0&&index!==body.length))return null
  const boundaries=[0]
  for(const point of body)boundaries.push(boundaries[boundaries.length-1]+point.length)
  const after=(value:number)=>boundaries.find(boundary=>boundary>=value)??body.length
  if(from===to){const caret=after(from);return {from:caret,to:caret}}
  return {from:boundaryAtOrBefore(boundaries,from),to:after(to)}
}

/** Preserve existing text and caret. Reject, rather than truncate, long insertions. */
export function insertCommentEmoji(body:string,start:number,end:number,item:CommentEmoji) {
  const option=COMMENT_EMOJIS.find(entry=>entry.kind===item.kind&&entry.value===item.value)
  if(!option)return null
  const from=Math.min(body.length,Math.max(0,Math.floor(start)||0))
  const to=Math.min(body.length,Math.max(from,Math.floor(end)||0))
  const aligned=alignEmojiSelection(body,from,to)
  if(!aligned)return null
  const value=body.slice(0,aligned.from)+option.value+body.slice(aligned.to)
  if(value.length>COMMENT_LENGTH_LIMIT)return null
  if(option.kind==='nova'){
    let count=0
    for(const candidate of value.matchAll(/:nova_[a-z]{1,16}:/g)){
      if(TOKEN_MAP.has(candidate[0])&&++count>MASCOT_EMOJI_LIMIT)return null
    }
  }
  return {value,caret:aligned.from+option.value.length}
}
