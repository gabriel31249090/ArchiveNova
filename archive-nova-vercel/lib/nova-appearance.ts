export const APPEARANCE_KEY='archiveNovaAppearance:v1'
export const THEME_KEY='archiveNovaTheme'
export const APPEARANCE_EVENT='archive-nova:appearance-change'
export const PALETTES=['classic','astral','paper','aurora','contrast','ocean','sakura','noir'] as const
export const BACKGROUNDS=['default','stars','paper','plain','custom'] as const
export const EFFECTS=['full','reduced','off'] as const
export type Palette=typeof PALETTES[number]
export type Background=typeof BACKGROUNDS[number]
export type Effects=typeof EFFECTS[number]
export type ThemeMode='light'|'dark'|'system'
export type Appearance={palette:Palette;background:Background;effects:Effects}
export const DEFAULT_APPEARANCE:Appearance={palette:'classic',background:'default',effects:'full'}
export function validateAppearance(value:unknown):Appearance{
 const v=value&&typeof value==='object'?value as Record<string,unknown>:{}
 return {palette:PALETTES.includes(v.palette as Palette)?v.palette as Palette:'classic',background:BACKGROUNDS.includes(v.background as Background)?v.background as Background:'default',effects:EFFECTS.includes(v.effects as Effects)?v.effects as Effects:'full'}
}
export function readAppearance():Appearance{
 if(typeof window==='undefined')return DEFAULT_APPEARANCE
 try{return validateAppearance(JSON.parse(window.localStorage.getItem(APPEARANCE_KEY)||'null'))}catch{return DEFAULT_APPEARANCE}
}
export function readThemeMode():ThemeMode{
 if(typeof window==='undefined')return 'light'
 try{const v=window.localStorage.getItem(THEME_KEY);return v==='dark'||v==='system'?v:'light'}catch{return 'light'}
}
export function resolvedTheme(mode:ThemeMode):'dark'|'light'{
 return mode==='dark'||(mode==='system'&&typeof window!=='undefined'&&window.matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light'
}
export function applyAppearance(pref=readAppearance(),mode=readThemeMode()){
 if(typeof document==='undefined')return
 const root=document.documentElement
 root.dataset.theme=resolvedTheme(mode)
 root.dataset.novaPalette=pref.palette
 root.dataset.novaBackground=pref.background
 root.dataset.novaEffects=pref.effects
}
export function saveAppearance(pref:Appearance,mode:ThemeMode){
 let persisted=true
 const valid=validateAppearance(pref)
 try{window.localStorage.setItem(APPEARANCE_KEY,JSON.stringify(valid));window.localStorage.setItem(THEME_KEY,mode)}catch{persisted=false}
 applyAppearance(valid,mode)
 if(persisted)window.dispatchEvent(new Event(APPEARANCE_EVENT))
 return persisted
}
export function saveThemeMode(mode:ThemeMode){return saveAppearance(readAppearance(),mode)}
export function subscribeAppearance(callback:()=>void){
 const media=window.matchMedia('(prefers-color-scheme: dark)')
 window.addEventListener('storage',callback);window.addEventListener(APPEARANCE_EVENT,callback);media.addEventListener('change',callback)
 return()=>{window.removeEventListener('storage',callback);window.removeEventListener(APPEARANCE_EVENT,callback);media.removeEventListener('change',callback)}
}
