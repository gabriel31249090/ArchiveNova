import {createClient} from '@/lib/supabase/server'
import {writerImageObjectName,isWebpImage,WRITER_IMAGE_MAX_BYTES} from '@/lib/writer-image'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}
const missing=()=>new Response('Not found',{status:404,headers})
export async function GET(_request:Request,{params}:{params:Promise<{owner:string;asset:string}>}){
 const {owner,asset}=await params,key=writerImageObjectName(owner,asset)
 if(!key)return missing()
 try{
  // Use the caller's Supabase session and bucket RLS. Never a service role.
  const client=await createClient()
  const {data,error}=await client.storage.from('writer-media-private').download(key)
  if(error||!data||data.size>WRITER_IMAGE_MAX_BYTES)return missing()
  const bytes=new Uint8Array(await data.arrayBuffer())
  if(!isWebpImage(bytes))return missing()
  return new Response(bytes,{headers:{...headers,'Content-Type':'image/webp','Content-Disposition':'inline'}})
 }catch{return missing()}
}
