'use client'
import {getAppearanceAccount,isAppearanceAccount,isAppearanceAccountReady,type AppearanceAccount} from './nova-appearance'
import {validateStaticCoverImage,assertStaticImageDimensions} from './nova-cover-image'
export const WALLPAPER_EVENT='archive-nova:wallpaper-change'
export const WALLPAPER_SIGNAL='archiveNovaWallpaperSignal:v1'
const DB='archive-nova-wallpaper-v1',STORE='private-media',LEGACY_KEY='current',LIMIT=8*1024*1024
export type Wallpaper={kind:'image'|'video';poster:Blob;video?:Blob;opacity:number;fit:'cover'|'contain'}
function database():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  if(typeof indexedDB==='undefined'){reject(Error('Armazenamento local indisponível.'));return}
  const q=indexedDB.open(DB,1);q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains(STORE))q.result.createObjectStore(STORE)}
  q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(Error('Não foi possível acessar a mídia local.'));q.onblocked=()=>reject(Error('Feche outras abas para acessar a mídia local.'))
 })
}
function notify(){try{localStorage.setItem(WALLPAPER_SIGNAL,String(Date.now())+'-'+Math.random().toString(36).slice(2))}catch{}window.dispatchEvent(new Event(WALLPAPER_EVENT))}
function valid(record:unknown):Wallpaper|null{
 if(!record||typeof record!=='object')return null
 const v=record as Partial<Wallpaper>
 if(!(v.poster instanceof Blob)||v.poster.type!=='image/jpeg'||v.poster.size>1024*1024||!v.poster.size)return null
 if(v.kind!=='image'&&v.kind!=='video')return null
 if(v.kind==='video'&&(!(v.video instanceof Blob)||!['video/mp4','video/webm'].includes(v.video.type)||v.video.size>LIMIT||!v.video.size))return null
 return {kind:v.kind,poster:v.poster,video:v.kind==='video'?v.video:undefined,opacity:typeof v.opacity==='number'&&Number.isFinite(v.opacity)?Math.max(.1,Math.min(.45,v.opacity)):.25,fit:v.fit==='contain'?'contain':'cover'}
}
function key(scope:AppearanceAccount){return scope.id?'current:account:'+scope.id:'current:guest'}
function requireScope(scope:AppearanceAccount){if(!isAppearanceAccountReady()||!isAppearanceAccount(scope))throw Error('A conta mudou. Confira o fundo antes de continuar.')}
async function readKey(scope:AppearanceAccount,storageKey:string){
 requireScope(scope)
 const db=await database()
 try{
  requireScope(scope)
  const result=await new Promise<Wallpaper|null>((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),q=tx.objectStore(STORE).get(storageKey);q.onsuccess=()=>resolve(valid(q.result));q.onerror=()=>reject(Error('Não foi possível ler o fundo.'));tx.onabort=()=>reject(Error('Não foi possível ler o fundo.'))})
  requireScope(scope);return result
 }finally{db.close()}
}
export async function readWallpaper(scope=getAppearanceAccount()){return readKey(scope,key(scope))}
export async function hasLegacyWallpaper(scope:AppearanceAccount){return Boolean(await readKey(scope,LEGACY_KEY))}
export async function writeWallpaper(value:Wallpaper|null,scope=getAppearanceAccount()){
 requireScope(scope)
 if(value&&!valid(value))throw Error('Fundo inválido.')
 const db=await database()
 try{
  requireScope(scope)
  await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);value?store.put(value,key(scope)):store.delete(key(scope));tx.oncomplete=()=>resolve();tx.onabort=()=>reject(Error('Espaço local insuficiente ou armazenamento bloqueado.'));tx.onerror=()=>reject(Error('Não foi possível salvar o fundo.'))})
 }finally{db.close()}
 notify()
}
// Explicit one-time migration: keep an unowned legacy record hidden from
// every account. Copy and remove the old key atomically only after confirmation,
// and never overwrite an existing scoped record.
export async function claimLegacyWallpaper(scope:AppearanceAccount){
 requireScope(scope);const db=await database()
 try{
  requireScope(scope)
  const result=await new Promise<Wallpaper>((resolve,reject)=>{
   const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE)
   let transferred:Wallpaper|null=null,message='Não foi possível recuperar o fundo antigo.'
   const stop=(reason:string)=>{message=reason;tx.abort()}
   tx.oncomplete=()=>transferred?resolve(transferred):reject(Error(message));tx.onabort=()=>reject(Error(message));tx.onerror=()=>reject(Error(message))
   const destination=store.get(key(scope))
   destination.onsuccess=()=>{
    if(!isAppearanceAccount(scope)){stop('A conta mudou.');return}
    if(destination.result!==undefined){stop('Já existe um fundo nesta conta. Exclua-o primeiro se quiser recuperar outro.');return}
    const previous=store.get(LEGACY_KEY)
    previous.onsuccess=()=>{
     if(!isAppearanceAccount(scope)){stop('A conta mudou.');return}
     const record=valid(previous.result);if(!record){stop('Nenhum fundo antigo válido foi encontrado.');return}
     transferred=record;store.put(record,key(scope));store.delete(LEGACY_KEY)
    }
   }
  })
  notify();return result
 }finally{db.close()}
}
function jpegPoster(source:CanvasImageSource,width:number,height:number):Promise<Blob>{
 const scale=Math.min(1,1920/Math.max(width,height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale))
 const ctx=canvas.getContext('2d');if(!ctx)return Promise.reject(Error('Canvas indisponível.'))
 ctx.fillStyle='#17181f';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,canvas.width,canvas.height)
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>{canvas.width=1;canvas.height=1;if(blob&&blob.size<=1024*1024)resolve(blob);else reject(Error('Não foi possível gerar uma prévia leve.'))},'image/jpeg',.78))
}
function waitVideo(video:HTMLVideoElement,event:string):Promise<void>{
 return new Promise((resolve,reject)=>{
  let timer:number
  const done=(error?:Error)=>{window.clearTimeout(timer);video.removeEventListener(event,onReady);video.removeEventListener('error',onError);error?reject(error):resolve()}
  const onReady=()=>done(),onError=()=>done(Error('Vídeo inválido ou codec não suportado.'))
  video.addEventListener(event,onReady,{once:true});video.addEventListener('error',onError,{once:true});timer=window.setTimeout(()=>done(Error('Não foi possível preparar a prévia do vídeo.')),8000)
 })
}
export async function prepareWallpaper(file:File):Promise<Wallpaper>{
 if(!file.size||file.size>LIMIT)throw Error('Escolha um arquivo de até 8 MB.')
 const isVideo=['video/mp4','video/webm'].includes(file.type),isImage=['image/jpeg','image/png','image/webp'].includes(file.type)
 if(!isVideo&&!isImage)throw Error('Use JPG, PNG, WebP estático, MP4 ou WebM.')
 // Video validation only needs the container signature. Avoid allocating the
 // complete (up to 8 MiB) file in JS before the browser's metadata decoder.
 const bytes=new Uint8Array(await (isVideo?file.slice(0,12):file).arrayBuffer())
 if(isImage){validateStaticCoverImage(bytes,file.type);assertStaticImageDimensions(bytes,file.type)}
 else if(file.type==='video/mp4'?String.fromCharCode(...bytes.slice(4,8))!=='ftyp':bytes[0]!==0x1a||bytes[1]!==0x45||bytes[2]!==0xdf||bytes[3]!==0xa3)throw Error('O conteúdo não corresponde ao formato de vídeo.')
 const url=URL.createObjectURL(file)
 try{
  if(isImage){const img=new Image();img.src=url;try{await img.decode();if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth>6000||img.naturalHeight>6000||img.naturalWidth*img.naturalHeight>24000000)throw Error('Dimensão da imagem acima do limite.');const poster=await jpegPoster(img,img.naturalWidth,img.naturalHeight);return{kind:'image',poster,opacity:.25,fit:'cover'}}finally{img.src=''}}
  const video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto'
  try{
   const metadata=waitVideo(video,'loadedmetadata');video.src=url;await metadata
   if(!Number.isFinite(video.duration)||video.duration<=0||video.duration>15.05)throw Error('O vídeo deve durar no máximo 15 segundos.')
   if(!video.videoWidth||!video.videoHeight||Math.max(video.videoWidth,video.videoHeight)>1920||video.videoWidth*video.videoHeight>2073600)throw Error('Use vídeo de até 1920 px por lado e 1080p.')
   if(video.readyState<2)await waitVideo(video,'loadeddata')
   const poster=await jpegPoster(video,video.videoWidth,video.videoHeight)
   return{kind:'video',poster,video:file.slice(0,file.size,file.type),opacity:.25,fit:'cover'}
  }finally{video.pause();video.removeAttribute('src');video.load()}
 }finally{URL.revokeObjectURL(url)}
}
