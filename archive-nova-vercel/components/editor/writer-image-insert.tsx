'use client'
import {useRef,useState} from 'react'
import type {Editor} from '@tiptap/core'
import {createClient} from '@/lib/supabase/client'
import {WRITER_IMAGE_MAX_BYTES,WRITER_IMAGE_PREFIX} from '@/lib/writer-image'
import {NovaIcon} from '@/components/ui/nova-icon'
import {validateStaticCoverImage,assertStaticImageDimensions} from '@/lib/nova-cover-image'
import {reportClientIssue} from '@/lib/client-diagnostic'

const enabled=process.env.NEXT_PUBLIC_NOVA_WRITER_IMAGES==='true'
class WriterImageInputError extends Error {}
const maxInputSide=6000,maxInputPixels=24_000_000
const sizeMessage='Imagem grande demais ou inválida. Use até 6.000 px por lado e 24 megapixels.'
async function compactImage(file:File):Promise<Blob>{
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size===0||file.size>10*1024*1024)throw new WriterImageInputError('Escolha JPEG, PNG ou WebP estático de até 10 MB.')
 // Read bounded compressed bytes and check the container and dimensions before
 // allocating decoded pixels. Real decoding still validates the source.
 const bytes=new Uint8Array(await file.arrayBuffer())
 try{validateStaticCoverImage(bytes,file.type)}catch{throw new WriterImageInputError('Use uma imagem JPEG, PNG ou WebP estática e válida.')}
 try{assertStaticImageDimensions(bytes,file.type,maxInputSide,maxInputPixels)}catch{throw new WriterImageInputError(sizeMessage)}
 const bitmap=await createImageBitmap(file).catch(()=>{throw new WriterImageInputError('Não foi possível abrir a imagem. Verifique o arquivo e tente novamente.')})
 try{
  if(bitmap.width<=0||bitmap.height<=0||bitmap.width>maxInputSide||bitmap.height>maxInputSide||bitmap.width*bitmap.height>maxInputPixels)throw new WriterImageInputError(sizeMessage)
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height))
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
  const context=canvas.getContext('2d');if(!context)throw new WriterImageInputError('Não foi possível preparar a imagem.')
  context.drawImage(bitmap,0,0,canvas.width,canvas.height)
  for(const quality of [.86,.70,.54,.38]){
   const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',quality))
   if(blob?.type==='image/webp'&&blob.size<=WRITER_IMAGE_MAX_BYTES)return blob
  }
  throw new WriterImageInputError('Não foi possível compactar a imagem para 1 MB.')
 }finally{bitmap.close()}
}
export function WriterImageInsert({editor}:{editor:Editor|null}){
 const input=useRef<HTMLInputElement>(null),inFlight=useRef(false)
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 if(!enabled||!editor)return null
 const upload=async(file:File)=>{
   if(inFlight.current)return
   inFlight.current=true;setBusy(true);setError('')
   try{
    const client=createClient(),user=(await client.auth.getUser()).data.user
    if(!user){setError('Entre na sua conta para guardar imagens privadas. O texto local continua salvo.');return}
    const blob=await compactImage(file),key=user.id+'/'+crypto.randomUUID()+'.webp'
    const current=(await client.auth.getUser()).data.user
    if(current?.id!==user.id)throw new WriterImageInputError('Sua conta mudou. Tente novamente.')
    const {error}=await client.storage.from('writer-media-private').upload(key,blob,{upsert:false,contentType:'image/webp',cacheControl:'0'})
    if(error){setError(error.message.includes('WRITER_MEDIA_QUOTA')?'Limite inicial de imagens atingido.':'Não foi possível salvar a imagem.');return}
    if(editor.isDestroyed||((await client.auth.getUser()).data.user?.id!==user.id)){setError('A imagem ficou na sua conta, mas o editor mudou.');return}
    editor.chain().focus().insertContent({type:'writerImage',attrs:{src:WRITER_IMAGE_PREFIX+key,alt:'',caption:'',width:70,layout:'center'}}).run()
   }catch(error){if(!(error instanceof WriterImageInputError))reportClientIssue('writer-image-insert');setError(error instanceof WriterImageInputError?error.message:'Não foi possível inserir a imagem. Tente novamente.')}
   finally{inFlight.current=false;setBusy(false);if(input.current)input.current.value=''}
 }
 return <div className="writer-image-insert"><input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file)}}/><button type="button" className="writer-tool-button writer-image-insert-button" disabled={busy} title="Inserir imagem" aria-label="Inserir imagem" onClick={()=>input.current?.click()}><NovaIcon name="image" size={17}/><span>{busy?'Salvando…':'Imagem'}</span></button>{error?<span role="alert" className="writer-image-insert-error">{error}</span>:null}</div>
}
