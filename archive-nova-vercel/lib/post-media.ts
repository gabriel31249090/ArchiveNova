import {safeExternalUrl} from './safe-external-url'
const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const objectPattern=new RegExp('^'+uuid+'/'+uuid+'\\.(jpg|png|webp|gif)$')
function isObjectName(value:string){return value===value.trim() && objectPattern.test(value)}
export function privatePostObjectName(owner:string,asset:string){const key=owner+'/'+asset;return isObjectName(key)?key:null}
export function safePostMediaUrl(value:unknown):string|null{
 if(typeof value==='string'&&value.startsWith('/api/post-media/')&&isObjectName(value.slice('/api/post-media/'.length)))return value
 return safeExternalUrl(value)
}
export function filterPostMediaUrls(values:unknown):string[]{return Array.isArray(values)?values.flatMap(value=>{const safe=safePostMediaUrl(value);return safe?[safe]:[]}):[]}
export function imageExtension(type:string){const types:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'};return Object.hasOwn(types,type)?types[type]:null}
