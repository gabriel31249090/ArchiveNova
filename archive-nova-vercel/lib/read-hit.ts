import 'server-only'
import { createHash, createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { sameOrigin, privateReply } from '@/lib/nova-queue/request'

const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const noAnalytics=()=>new NextResponse(null,{status:204,headers:{'Cache-Control':'private, no-store'}})

export async function recordReadHit(request: NextRequest,workId:string,chapterId:string|null){
  if(!UUID_RE.test(workId)||(chapterId!==null&&!UUID_RE.test(chapterId)))return privateReply({error:'invalid_id'},400)
  if(!sameOrigin(request))return privateReply({error:'forbidden'},403)
  const admin=createAdminClient(), salt=process.env.HIT_HASH_SALT
  if(!admin||!salt)return noAnalytics()
  try{
    // A trusted deployment replaces x-vercel-forwarded-for; do not trust
    // arbitrary forwarding headers or use client-controlled network identifiers.
    const forwarded=process.env.VERCEL==='1'?request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim():null
    const network=forwarded&&isIP(forwarded)?forwarded:'local-or-unknown'
    const day=new Date().toISOString().slice(0,10)
    const networkKey=createHmac('sha256',salt).update('nova-hit-net:v1:'+day+':'+network).digest('hex')
    const ua=(request.headers.get('user-agent')||'unknown').slice(0,512)
    // Preserve daily deduplication format for existing legitimate visitors.
    const visitorKey=createHash('sha256').update(salt+'|'+day+'|'+network+'|'+ua).digest('hex')
    let source='Direto'
    const referer=request.headers.get('referer')
    if(referer)try{const url=new URL(referer);if(['http:','https:'].includes(url.protocol))source=url.host===request.headers.get('host')?'Archive Nova':url.hostname.slice(0,80)}catch{}
    // getUser verifies cookies against Auth; no client-supplied identity is trusted.
    const supabase=await createClient()
    const {data}=await supabase.auth.getUser()
    const {error}=await admin.rpc('nova_record_read_hit',{target_work:workId,target_chapter:chapterId,viewer_id:data.user?.id??null,network_key:networkKey,visitor_key:visitorKey,referrer_source:source})
    if(error)console.warn('Archive Nova analytics temporarily unavailable')
  }catch{
    // Never expose target existence, raw DB/provider errors, IPs or secrets.
    console.warn('Archive Nova analytics temporarily unavailable')
  }
  return noAnalytics()
}
