import 'server-only'
import {createAdminClient} from '@/lib/supabase/admin'

const BUCKET='nova-profile-media-private'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
type Lease={asset_id:string;kind:'avatar'|'banner';poster_path:string;animation_path:string|null;lease_id:string}
function validLease(value:unknown,owner:string):value is Lease {
 if(!value||typeof value!=='object')return false
 const v=value as Record<string,unknown>
 if(typeof v.asset_id!=='string'||!uuid.test(v.asset_id)||typeof v.lease_id!=='string'||!uuid.test(v.lease_id))return false
 if(v.kind!=='avatar'&&v.kind!=='banner')return false
 const base=owner+'/'+v.kind+'/'+v.asset_id
 return v.poster_path===base+'/poster.webp'&&(v.animation_path===null||v.animation_path===base+'/animation.webp')
}

/**
 * Bounded best-effort retry of known retired profile media. The database
 * atomically forbids rebinding these IDs and leases only formerly bound or expired staged
 * exact keys. A Storage API failure leaves the lease for future retry.
 * Only acknowledged absence scrubs the pending tombstone. Never scan
 * unknown files or infer that a failed/ambiguous upload was never bound.
 */
export async function reclaimRetiredProfileMedia(owner:string,requestSignal?:AbortSignal):Promise<void> {
 if(!uuid.test(owner))return
 try{
  const timeout=AbortSignal.timeout(4000)
  const admin=createAdminClient(requestSignal?AbortSignal.any([requestSignal,timeout]):timeout)
  if(!admin)return
  const claimed=await admin.rpc('nova_claim_retired_profile_media',{target_owner:owner})
  if(claimed.error||!Array.isArray(claimed.data)||claimed.data.length>2)return
  const leases=claimed.data
  if(!leases.every(lease=>validLease(lease,owner))||new Set(leases.map(lease=>lease.asset_id)).size!==leases.length)return
  for(const lease of leases){
   try{
    const keys=[lease.poster_path,...(lease.animation_path?[lease.animation_path]:[])]
    const removed=await admin.storage.from(BUCKET).remove(keys)
    if(removed.error)continue
    // An OK from Storage alone is insufficient. SQL verifies the keys
    // are absent and that this exact, still-current lease owns the ID.
    await admin.rpc('nova_ack_retired_profile_media',{target_owner:owner,target_asset:lease.asset_id,target_lease:lease.lease_id})
   }catch{/* Lease remains pending; later eligible requests retry safely. */}
  }
 }catch{/* Cleanup is independent of successful bind/unbind responses. */}
}
