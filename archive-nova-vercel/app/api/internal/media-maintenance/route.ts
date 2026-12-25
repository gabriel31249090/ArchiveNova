import {timingSafeEqual} from 'node:crypto'
import type {NextRequest} from 'next/server'
import {createAdminClient} from '@/lib/supabase/admin'
import {privateReply} from '@/lib/nova-queue/request'
import {reclaimRetiredProfileMedia} from '@/lib/nova-profile-media-retired'
import {reclaimRetiredWorkCovers} from '@/lib/nova-work-cover-retired'

export const runtime='nodejs'
export const dynamic='force-dynamic'
export const maxDuration=30
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
type Candidate={media_kind:'profile'|'cover';owner_id:string}
function candidate(value:unknown):value is Candidate {
 if(!value||typeof value!=='object')return false
 const v=value as Record<string,unknown>
 return (v.media_kind==='profile'||v.media_kind==='cover')&&typeof v.owner_id==='string'&&uuid.test(v.owner_id)
}
function authorized(request:NextRequest) {
 const secret=process.env.NOVA_MEDIA_MAINTENANCE_SECRET
 if(!secret||Buffer.byteLength(secret)<32)return false
 const actual=request.headers.get('authorization')||''
 const expected='Bearer '+secret
 if(Buffer.byteLength(actual)!==Buffer.byteLength(expected))return false
 return timingSafeEqual(Buffer.from(actual),Buffer.from(expected))
}
/** Opt-in operator-only endpoint. No cron schedule is enabled by this code.
 * Accept no owner or path from the request. Return aggregate attempts only;
 * success of discovery does not imply any object was deleted.
 */
export async function POST(request:NextRequest) {
 if(process.env.NOVA_MEDIA_MAINTENANCE_ENABLED!=='true')return privateReply({error:'not_found'},404)
 if(!authorized(request))return privateReply({error:'not_found'},404)
 try{
  const overall=AbortSignal.any([request.signal,AbortSignal.timeout(22000)])
  const admin=createAdminClient(overall)
  if(!admin)return privateReply({error:'unavailable'},503)
  const found=await admin.rpc('nova_media_cleanup_owners',{max_per_bucket:2})
  if(found.error||!Array.isArray(found.data)||found.data.length>4)return privateReply({error:'unavailable'},503)
  const rows=found.data
  if(!rows.every(candidate)||rows.filter(r=>r.media_kind==='profile').length>2||rows.filter(r=>r.media_kind==='cover').length>2||
    new Set(rows.map(r=>r.media_kind+'/'+r.owner_id)).size!==rows.length)return privateReply({error:'unavailable'},503)
  let attempted=0
  for(const row of rows){
   if(overall.aborted)break
   if(row.media_kind==='profile')await reclaimRetiredProfileMedia(row.owner_id,overall)
   else await reclaimRetiredWorkCovers(row.owner_id,overall)
   attempted++
  }
  return privateReply({state:'attempted',attempted,remaining:rows.length-attempted})
 }catch{return privateReply({error:'unavailable'},503)}
}
