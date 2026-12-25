import 'server-only'
import {createAdminClient} from '@/lib/supabase/admin'
const BUCKET='nova-work-covers-private'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
type Lease={asset_id:string;work_id:string;face:'front'|'back'|'spine';display_path:string;thumb_path:string;lease_id:string}
function validLease(value:unknown,owner:string):value is Lease {
 if(!value||typeof value!=='object')return false
 const v=value as Record<string,unknown>
 if(typeof v.asset_id!=='string'||!uuid.test(v.asset_id)||typeof v.work_id!=='string'||!uuid.test(v.work_id)||typeof v.lease_id!=='string'||!uuid.test(v.lease_id)||!['front','back','spine'].includes(String(v.face)))return false
 const base=owner+'/'+v.work_id+'/'+v.asset_id
 return v.display_path===base+'/display.webp'&&v.thumb_path===base+'/thumb.webp'
}
/** Only reclaim exact retired namespaces irreversibly barred from binding.
 * No guesses from a failed response, no unknown legacy files, no SQL Storage writes.
 */
export async function reclaimRetiredWorkCovers(owner:string,requestSignal?:AbortSignal):Promise<void> {
 if(!uuid.test(owner))return
 try{
  const deadline=AbortSignal.timeout(4000)
  const admin=createAdminClient(requestSignal?AbortSignal.any([requestSignal,deadline]):deadline)
  if(!admin)return
  const claimed=await admin.rpc('nova_claim_retired_work_cover',{target_owner:owner})
  if(claimed.error||!Array.isArray(claimed.data)||claimed.data.length>2)return
  const leases=claimed.data
  if(!leases.every(lease=>validLease(lease,owner))||new Set(leases.map(lease=>lease.asset_id)).size!==leases.length)return
  for(const lease of leases){
   try{
    const removed=await admin.storage.from(BUCKET).remove([lease.display_path,lease.thumb_path])
    if(!removed.error)await admin.rpc('nova_ack_retired_work_cover',{target_owner:owner,target_asset:lease.asset_id,target_lease:lease.lease_id})
   }catch{/* Leave lease for later retry; binding result is independent. */}
  }
 }catch{/* Storage cleanup cannot fail a completed edit. */}
}
