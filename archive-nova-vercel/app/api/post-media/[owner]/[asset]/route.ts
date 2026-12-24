import {NextResponse} from 'next/server'
import {createClient} from '@/lib/supabase/server'
import {privatePostObjectName} from '@/lib/post-media'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
const missing=()=>new Response('Not found',{status:404,headers})

export async function GET(_request:Request,{params}:{params:Promise<{owner:string;asset:string}>}){
 const {owner,asset}=await params
 const key=privatePostObjectName(owner,asset)
 if(!key)return missing()
 try{
  const client=await createClient()
  // Storage checks its own RLS under the current caller; no service key or user ID from the request is trusted.
  const signed=await client.storage.from('post-media-private').createSignedUrl(key,30)
  if(signed.error||!signed.data?.signedUrl)return missing()
  const url=new URL(signed.data.signedUrl),configured=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL||'')
  if(url.origin!==configured.origin||url.pathname!=='/storage/v1/object/sign/post-media-private/'+key||!url.searchParams.get('token'))return missing()
  return NextResponse.redirect(url,{status:307,headers})
 }catch{return missing()}
}
