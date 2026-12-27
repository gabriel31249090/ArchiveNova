import type {NextRequest} from 'next/server'
import {artEnabled,readArt,readCurrentPublicNotice} from '@/lib/nova-landing-art-server'
import {artId,decodeArt,publicArt} from '@/lib/nova-landing-art'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}
const missing=()=>new Response('Not found',{status:404,headers})
export async function GET(request:NextRequest){
 const id=request.nextUrl.searchParams.get('id')
 if(!artEnabled()||!artId(id))return missing()
 try{
  const [notice,state]=await Promise.all([readCurrentPublicNotice(),readArt(true)])
  if(publicArt(state,notice)?.id!==id)return missing()
  const bytes=decodeArt(state?.image);if(!bytes)return missing()
  return new Response(new Uint8Array(bytes).buffer,{headers:{...headers,'Content-Type':'image/webp','Content-Disposition':'inline'}})
 }catch{return missing()}
}
