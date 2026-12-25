import {applyLocalCustomColors,readCustomColors,writeCustomColors,validateCustomColors,DEFAULT_CUSTOM_COLORS,type CustomColors} from './nova-custom-colors.ts'
export const APPEARANCE_KEY='archiveNovaAppearance:v1'
export const THEME_KEY='archiveNovaTheme'
export const APPEARANCE_EVENT='archive-nova:appearance-change'
export const PALETTES=['classic','astral','paper','aurora','contrast','ocean','sakura','noir','forest','coffee','lavender','aero'] as const
export const BACKGROUNDS=['default','stars','paper','plain','custom'] as const
export const FRAMES=['archive','medieval','victorian','cozy','lofi','beach'] as const
export type Frame=typeof FRAMES[number]
export const EFFECTS=['full','reduced','off'] as const
export type Palette=typeof PALETTES[number]
export type Background=typeof BACKGROUNDS[number]
export type Effects=typeof EFFECTS[number]
export type ThemeMode='light'|'dark'|'system'
export type Appearance={palette:Palette;background:Background;effects:Effects;frame:Frame;surprises:boolean}
export const DEFAULT_APPEARANCE:Appearance={palette:'classic',background:'default',effects:'full',frame:'archive',surprises:true}
export function validateAppearance(value:unknown):Appearance{
 const v=value&&typeof value==='object'?value as Record<string,unknown>:{}
 return {palette:PALETTES.includes(v.palette as Palette)?v.palette as Palette:'classic',background:BACKGROUNDS.includes(v.background as Background)?v.background as Background:'default',effects:EFFECTS.includes(v.effects as Effects)?v.effects as Effects:'full',frame:FRAMES.includes(v.frame as Frame)?v.frame as Frame:'archive',surprises:v.surprises!==false}
}
let activeAppearanceAccount:string|null=null
let appearanceAccountGeneration=0
let appearanceAccountReady=false
export type AppearanceAccount={id:string|null;generation:number}
export function isAppearanceAccountReady(){return appearanceAccountReady}
export function getAppearanceAccount():AppearanceAccount{return {id:activeAppearanceAccount,generation:appearanceAccountGeneration}}
export function isAppearanceAccount(snapshot:AppearanceAccount){return snapshot.id===activeAppearanceAccount&&snapshot.generation===appearanceAccountGeneration}
const validAccount=(id:string|null|undefined)=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
const scopedKey=(key:string)=>activeAppearanceAccount?key+':account:'+activeAppearanceAccount:key
export function setAppearanceAccount(id:string|null){
 const next=validAccount(id)?id:null
 if(next===activeAppearanceAccount&&appearanceAccountReady)return
 activeAppearanceAccount=next;appearanceAccountReady=true;appearanceAccountGeneration++
 if(typeof window!=='undefined'){applyAppearance();window.dispatchEvent(new Event(APPEARANCE_EVENT))}
}
export function initializeNewAppearanceAccount(id:string|null|undefined){
 if(!validAccount(id)||typeof window==='undefined')return
 // The verified signup path knows this is a new account. Do not overwrite
 // another account's local choice or the device guest defaults.
 if(activeAppearanceAccount!==id||!appearanceAccountReady){activeAppearanceAccount=id!;appearanceAccountReady=true;appearanceAccountGeneration++}
 const key=scopedKey(APPEARANCE_KEY),modeKey=scopedKey(THEME_KEY)
 try{if(window.localStorage.getItem(key)===null){window.localStorage.setItem(key,JSON.stringify(DEFAULT_APPEARANCE));window.localStorage.setItem(modeKey,'light')}}catch{}
 applyAppearance()
 window.dispatchEvent(new Event(APPEARANCE_EVENT))
}
function readScoped(key:string){return window.localStorage.getItem(scopedKey(key))??window.localStorage.getItem(key)}
export function readAppearance():Appearance{
 if(typeof window==='undefined')return DEFAULT_APPEARANCE
 try{return validateAppearance(JSON.parse(readScoped(APPEARANCE_KEY)||'null'))}catch{return DEFAULT_APPEARANCE}
}
export function readThemeMode():ThemeMode{
 if(typeof window==='undefined')return 'light'
 try{const v=readScoped(THEME_KEY);return v==='dark'||v==='system'?v:'light'}catch{return 'light'}
}
export function resolvedTheme(mode:ThemeMode):'dark'|'light'{
 return mode==='dark'||(mode==='system'&&typeof window!=='undefined'&&window.matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light'
}
export function applyAppearance(pref=readAppearance(),mode=readThemeMode()){
 if(typeof document==='undefined')return
 const root=document.documentElement
 const resolved=resolvedTheme(mode)
 // The before-paint bootstrap already applies the guest attributes. Avoid
 // reassigning unchanged values and triggering unnecessary style invalidation.
 const attrs={theme:resolved,novaPalette:pref.palette,novaBackground:pref.background,novaEffects:pref.effects,novaFrame:pref.frame}
 for(const [key,value] of Object.entries(attrs))if(root.dataset[key]!==value)root.dataset[key]=value
 applyLocalCustomColors(root,readCustomColors(activeAppearanceAccount),resolved,pref.palette)
}
export function saveAppearance(pref:Appearance,mode:ThemeMode){
 let persisted=true
 const valid=validateAppearance(pref)
 try{window.localStorage.setItem(scopedKey(APPEARANCE_KEY),JSON.stringify(valid));window.localStorage.setItem(scopedKey(THEME_KEY),mode)}catch{persisted=false}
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

export function readAccountCustomColors(){return readCustomColors(activeAppearanceAccount)}
export function saveAccountCustomColors(value:CustomColors){
 const valid=validateCustomColors(value)
 const persisted=writeCustomColors(activeAppearanceAccount,valid)
 if(typeof document!=='undefined')applyLocalCustomColors(document.documentElement,valid,resolvedTheme(readThemeMode()),readAppearance().palette)
 if(persisted&&typeof window!=='undefined')window.dispatchEvent(new Event(APPEARANCE_EVENT))
 return persisted
}
export function resetAccountCustomColors(){return saveAccountCustomColors(DEFAULT_CUSTOM_COLORS)}
