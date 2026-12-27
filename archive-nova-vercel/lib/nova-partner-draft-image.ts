/** Private browser-only campaign artwork. Never sent to a server. */
import {assertStaticImageDimensions,validateStaticCoverImage} from './nova-cover-image.ts'

export const PRIVATE_AD_IMAGE_INPUT_BYTES=4*1024*1024
export const PRIVATE_AD_IMAGE_OUTPUT_BYTES=120*1024
export const PRIVATE_AD_IMAGE_PREFIX='data:image/jpeg;base64,'
export const PRIVATE_AD_DRAFT_MAX_CHARS=2_000_000
const TYPES=['image/jpeg','image/png','image/webp']
export function privateAdImage(value:unknown):string|null{
 if(typeof value!=='string'||!value.startsWith(PRIVATE_AD_IMAGE_PREFIX)||value.length>PRIVATE_AD_IMAGE_PREFIX.length+Math.ceil(PRIVATE_AD_IMAGE_OUTPUT_BYTES/3)*4)return null
 try{
  const encoded=value.slice(PRIVATE_AD_IMAGE_PREFIX.length)
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)||encoded.length%4!==0)return null
  const decoded=atob(encoded)
  if(decoded.length>PRIVATE_AD_IMAGE_OUTPUT_BYTES)return null
  const bytes=Uint8Array.from(decoded,c=>c.charCodeAt(0))
  validateStaticCoverImage(bytes,'image/jpeg')
  assertStaticImageDimensions(bytes,'image/jpeg',1200,1200*1200)
  return value
 }catch{return null}
}

export async function preparePrivateAdImage(file:File):Promise<string>{
 if(!TYPES.includes(file.type)||!file.size||file.size>PRIVATE_AD_IMAGE_INPUT_BYTES)throw Error('Use uma imagem JPG, PNG ou WebP estática de até 4 MB.')
 const bytes=new Uint8Array(await file.arrayBuffer())
 validateStaticCoverImage(bytes,file.type)
 assertStaticImageDimensions(bytes,file.type,4096,12_000_000)
 const url=URL.createObjectURL(file)
 const image=new Image()
 const canvas=document.createElement('canvas')
 try{
  image.src=url;await image.decode()
  const w=image.naturalWidth,h=image.naturalHeight
  if(!w||!h||Math.max(w,h)>4096||w*h>12_000_000)throw Error('A imagem tem dimensões acima do limite.')
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Não foi possível preparar a imagem.')
  for(const limit of [1200,960,720]){
   const scale=Math.min(1,limit/Math.max(w,h))
   canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale))
   ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height)
   for(const quality of [.85,.72,.58]){
    const result=privateAdImage(canvas.toDataURL('image/jpeg',quality))
    if(result)return result
   }
  }
  throw Error('Não foi possível gerar uma prévia leve. Escolha outra imagem.')
 }finally{image.src='';URL.revokeObjectURL(url);canvas.width=1;canvas.height=1}
}
