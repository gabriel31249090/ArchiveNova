import assert from 'node:assert/strict'
import {DEFAULT_APPEARANCE,APPEARANCE_KEY,THEME_KEY,validateAppearance,readAppearance,readThemeMode,saveAppearance,setAppearanceAccount,initializeNewAppearanceAccount} from '../../lib/nova-appearance.ts'
const values=new Map();globalThis.window={localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)},dispatchEvent:()=>{},matchMedia:()=>({matches:false})};globalThis.document={documentElement:{dataset:{}}}
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const first='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',second='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
eq(readAppearance(),DEFAULT_APPEARANCE);eq(readThemeMode(),'light')
eq(validateAppearance({frame:'url(evil)',palette:'x',effects:'junk'}),DEFAULT_APPEARANCE)
eq(validateAppearance({palette:'ocean',background:'paper',effects:'off'}),{palette:'ocean',background:'paper',effects:'off',frame:'archive',surprises:true})
const guest={palette:'sakura',background:'paper',effects:'off',frame:'victorian',surprises:false}
saveAppearance(guest,'dark');eq(readAppearance(),guest)
initializeNewAppearanceAccount(first);eq(readAppearance(),DEFAULT_APPEARANCE);eq(readThemeMode(),'light')
eq(JSON.parse(values.get(APPEARANCE_KEY)),guest);eq(values.get(THEME_KEY),'dark')
const own={...DEFAULT_APPEARANCE,frame:'medieval',palette:'paper'}
saveAppearance(own,'dark');eq(readAppearance(),own)
setAppearanceAccount(null);eq(readAppearance(),guest);eq(readThemeMode(),'dark')
initializeNewAppearanceAccount(second);eq(readAppearance(),DEFAULT_APPEARANCE);eq(readThemeMode(),'light')
setAppearanceAccount(first);eq(readAppearance(),own);eq(readThemeMode(),'dark')
initializeNewAppearanceAccount(first);eq(readAppearance(),own)
setAppearanceAccount('x');eq(readAppearance(),guest)
eq(values.has(APPEARANCE_KEY+':account:x'),false)
console.log('Nova account appearance assertions:',checks)
