export const PAPER_PALETTES = {
  archive: null,
  ivory: {background:'#fffaf0',ink:'#352c28'},
  parchment: {background:'#ead8b8',ink:'#382e20'},
  sage: {background:'#e1ecdf',ink:'#243a2c'},
  mist: {background:'#e4eefa',ink:'#213348'},
  midnight: {background:'#19243b',ink:'#f3f0e5'},
  custom: null,
} as const
export const PAPER_TEXTURES=['smooth','grain','linen','fibers'] as const
export const PAPER_FONTS=['default','classic','bookish','humanist','clean','mono'] as const
export type PaperPalette=keyof typeof PAPER_PALETTES
export type PaperTexture=typeof PAPER_TEXTURES[number]
export type PaperFont=typeof PAPER_FONTS[number]
export type ReaderPaperPreferences={palette:PaperPalette;texture:PaperTexture;strength:0|1|2;font:PaperFont;customBackground:string;customInk:string;overrideAuthor:boolean}
export const DEFAULT_READER_PAPER:ReaderPaperPreferences={palette:'archive',texture:'smooth',strength:1,font:'default',customBackground:'#fffaf0',customInk:'#352c28',overrideAuthor:false}
const themePairs={
 DARK:{background:'#1c191d',ink:'#f4eef0'},
 LIGHT:{background:'#ffffff',ink:'#292326'},
 SEPIA:{background:'#f1e6cf',ink:'#3b3027'},
} as const
export type BaseReaderTheme=keyof typeof themePairs
const inSet=<T extends string>(values:readonly T[],value:unknown,fallback:T):T=>typeof value==='string'&&values.includes(value as T)?value as T:fallback
const hex=(value:unknown,fallback:string)=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():fallback
export function normalizeReaderPaper(value:unknown):ReaderPaperPreferences{
 const v=value&&typeof value==='object'?value as Record<string,unknown>:{}
 return {
  palette:inSet(Object.keys(PAPER_PALETTES) as PaperPalette[],v.palette,'archive'),
  texture:inSet(PAPER_TEXTURES,v.texture,'smooth'),
  strength:v.strength===0||v.strength===1||v.strength===2?v.strength:1,
  font:inSet(PAPER_FONTS,v.font,'default'),
  customBackground:hex(v.customBackground,DEFAULT_READER_PAPER.customBackground),
  customInk:hex(v.customInk,DEFAULT_READER_PAPER.customInk),
  overrideAuthor:v.overrideAuthor===true,
 }
}
function luminance(value:string){
 const channels=[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255).map(c=>c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4))
 return .2126*channels[0]+.7152*channels[1]+.0722*channels[2]
}
export function paperContrast(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
export function resolveReaderPaper(prefs:ReaderPaperPreferences,theme:BaseReaderTheme){
 const chosen=prefs.palette==='custom'?{background:prefs.customBackground,ink:prefs.customInk}:PAPER_PALETTES[prefs.palette]||themePairs[theme]||themePairs.DARK
 const adjusted=paperContrast(chosen.background,chosen.ink)<4.5
 const ink=adjusted?(paperContrast(chosen.background,'#000000')>=paperContrast(chosen.background,'#ffffff')?'#000000':'#ffffff'):chosen.ink
 const ratio=paperContrast(chosen.background,ink)
 // Subtle patterns are visually decorative. Keep a flat surface if a custom
 // pair has little margin above the nominal text contrast threshold.
 const strength=prefs.texture==='smooth'||ratio<5.5?0:prefs.strength
 return {background:chosen.background,ink,ratio,adjusted,strength,custom:prefs.palette!=='archive'}
}
export function readReaderPaper(storage:Pick<Storage,'getItem'>|null,key:string){
 try{return normalizeReaderPaper(JSON.parse(storage?.getItem(key)||'null'))}catch{return {...DEFAULT_READER_PAPER}}
}
export function writeReaderPaper(storage:Pick<Storage,'setItem'>|null,key:string,value:ReaderPaperPreferences){
 try{if(!storage)return false;storage.setItem(key,JSON.stringify(normalizeReaderPaper(value)));return true}catch{return false}
}
