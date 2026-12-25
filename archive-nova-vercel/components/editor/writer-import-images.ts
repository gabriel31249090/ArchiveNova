'use client'
import {createClient} from '@/lib/supabase/client'
import {sanitizeStoryHtml} from '@/lib/safe-story-html'
import {isWebpImage,WRITER_IMAGE_MAX_BYTES,WRITER_IMAGE_PREFIX,writerImageAlt} from '@/lib/writer-image'
import type {ImportedImage} from '@/lib/writer-image-import'

const enabled=process.env.NEXT_PUBLIC_NOVA_WRITER_IMAGES==='true'
const marker=/^NOVAIMG[a-f0-9]{36}END$/
const allMarkers=/NOVAIMG[a-f0-9]{36}END/g
function escapeHtml(value:string){return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')}
/** Called only after the author chooses to apply an import, never for the preview. */
export async function materializeImportedImages(html:string,images:ImportedImage[]|undefined,scope?:{id:string;isCurrent:()=>boolean}){
 if(scope&&!scope.isCurrent())throw new Error('Sua conta mudou. Importe novamente.')
 const clean=sanitizeStoryHtml(html),keys=new Map<string,string>();let uploaded=0,skipped=0,total=0
 const supplied=Array.isArray(images)?images.slice(0,10):[]
 if(!supplied.length)return {html:clean,uploaded,skipped}
 const client=createClient(),user=(await client.auth.getUser()).data.user
 if(!user||scope&&(user.id!==scope.id||!scope.isCurrent()))throw new Error('Entre na sua conta antes de guardar as imagens.')
 for(const image of supplied){
  if(scope&&!scope.isCurrent())throw new Error('Sua conta mudou. Importe novamente.')
  if(!image||typeof image.token!=='string'||!marker.test(image.token)||keys.has(image.token)||!clean.includes(image.token))continue
  const alt=writerImageAlt(image.alt),placeholder='[Imagem não importada'+(alt?': '+escapeHtml(alt):'')+']'
  keys.set(image.token,placeholder)
  if(!enabled||typeof image.base64!=='string'||image.base64.length>Math.ceil(WRITER_IMAGE_MAX_BYTES/3)*4){skipped++;continue}
  try{
   const raw=atob(image.base64),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0))
   if(!isWebpImage(bytes)||total+bytes.length>2*1024*1024){skipped++;continue}
   total+=bytes.length
   const current=(await client.auth.getUser()).data.user
   if(current?.id!==user.id||scope&&!scope.isCurrent())throw new Error('Sua conta mudou. Importe novamente.')
   const key=user.id+'/'+crypto.randomUUID()+'.webp',blob=new Blob([bytes],{type:'image/webp'})
   const {error}=await client.storage.from('writer-media-private').upload(key,blob,{upsert:false,contentType:'image/webp',cacheControl:'0'})
   if(error){skipped++;continue}
   keys.set(image.token,'<figure class="an-writer-image" data-writer-image="true" data-layout="center" data-width="70" style="width:70%"><img src="'+WRITER_IMAGE_PREFIX+key+'" alt="'+escapeHtml(alt)+'"/></figure>');uploaded++
  }catch{skipped++}
 }
 if((await client.auth.getUser()).data.user?.id!==user.id||scope&&!scope.isCurrent())throw new Error('Sua conta mudou. Nenhum texto foi aplicado.')
 // Substitute only text markers, never attributes. A fresh HTML parse normalizes
 // a drawing inside a paragraph into separate, valid figure+paragraph blocks.
 const doc=new DOMParser().parseFromString(clean,'text/html'),walker=doc.createTreeWalker(doc.body,NodeFilter.SHOW_TEXT),nodes:Text[]=[]
 while(walker.nextNode())nodes.push(walker.currentNode as Text)
 for(const node of nodes){
  const text=node.data
  if(!marker.test(text)&&!text.match(allMarkers))continue
  const fragment=doc.createDocumentFragment();let at=0
  for(const match of text.matchAll(allMarkers)){
   fragment.append(doc.createTextNode(text.slice(at,match.index)))
   const value=keys.get(match[0])||match[0]
   if(value.startsWith('<figure')){
    const template=doc.createElement('template');template.innerHTML=value;fragment.append(template.content)
   }else{
    const template=doc.createElement('template');template.innerHTML=value;fragment.append(doc.createTextNode(template.content.textContent||''))
   }
   at=match.index+match[0].length
  }
  fragment.append(doc.createTextNode(text.slice(at)));node.replaceWith(fragment)
 }
 const normalized=new DOMParser().parseFromString(doc.body.innerHTML,'text/html').body.innerHTML
 return {html:sanitizeStoryHtml(normalized),uploaded,skipped}
}
