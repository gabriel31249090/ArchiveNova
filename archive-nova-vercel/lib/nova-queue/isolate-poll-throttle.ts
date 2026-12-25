// Opportunistic per-process throttle. The transactional database limiter remains the
// authority across instances/regions. Store only opaque signed visitor UUIDs.
export function createPollThrottle(capacity=4096,intervalMs=8000){
 if(!Number.isSafeInteger(capacity)||capacity<1||!Number.isSafeInteger(intervalMs)||intervalMs<1)throw Error('Invalid local throttle configuration')
 const visits=new Map<string,number>()
 return {
  allow(id:string,now=Date.now()){
   const previous=visits.get(id)
   if(previous!==undefined&&now-previous<intervalMs)return false
   // Reinsert refreshed identity so eviction always removes the oldest entry.
   visits.delete(id)
   while(visits.size>=capacity){
    const oldest=visits.keys().next().value
    if(oldest===undefined)break
    visits.delete(oldest)
   }
   visits.set(id,now)
   return true
  },
 }
}
