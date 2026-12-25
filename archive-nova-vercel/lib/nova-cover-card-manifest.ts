'use client'
import {createClient} from '@/lib/supabase/client'
export const WORK_COVER_CARDS_ENABLED=process.env.NEXT_PUBLIC_NOVA_WORK_COVERS==='true'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
type Listener=(exists:boolean)=>void
const listeners=new Map<string,Set<Listener>>()
const pending=new Set<string>(),inflight=new Set<string>()
let timer:ReturnType<typeof setTimeout>|undefined,epoch=0,scope:string|null|undefined
let authSub:{unsubscribe:()=>void}|undefined
function schedule(){
 if(timer!==undefined||!pending.size)return
 timer=setTimeout(()=>{timer=undefined;void flush()},32)
}
async function flush(){
 const ids=Array.from(pending).slice(0,60).filter(id=>listeners.has(id))
 for(const id of ids){pending.delete(id);inflight.add(id)}
 // Drop any requests abandoned before the timer fires.
 for(const id of pending)if(!listeners.has(id))pending.delete(id)
 schedule()
 if(!ids.length)return
 const generation=epoch
 let found=new Set<string>()
 try{
  const {data,error}=await createClient().from('work_cover_assets').select('work_id').eq('face','front').in('work_id',ids)
  if(!error)found=new Set((data||[]).map(row=>row.work_id).filter(id=>typeof id==='string'&&ids.includes(id)))
 }catch{}
 if(generation!==epoch)return
 for(const id of ids){inflight.delete(id);for(const notify of listeners.get(id)||[])notify(found.has(id))}
}
function reset(next:string|null){
 if(scope===undefined){scope=next;return}
 if(next===scope)return
 scope=next;epoch++;inflight.clear();pending.clear()
 // Remove previously decoded art immediately on account switch. Re-check
 // current caller access in a later task, never inside the Auth callback.
 for(const [id,set] of listeners){for(const notify of set)notify(false);pending.add(id)}
 schedule()
}
/** Only use this after the card becomes visible/near the viewport. No static
 * public manifest, browser storage, or cross-account cache is held. */
export function requestVisibleCover(id:string,notify:Listener){
 if(!WORK_COVER_CARDS_ENABLED||!uuid.test(id))return()=>{}
 if(!listeners.size){
  try{authSub=createClient().auth.onAuthStateChange((_event,session)=>reset(session?.user.id||null)).data.subscription}catch{}
 }
 const set=listeners.get(id)||new Set<Listener>()
 set.add(notify);listeners.set(id,set)
 if(!inflight.has(id))pending.add(id)
 schedule()
 return()=>{
  const current=listeners.get(id);current?.delete(notify)
  if(!current?.size){listeners.delete(id);pending.delete(id)}
  if(!listeners.size){
   if(timer!==undefined)clearTimeout(timer)
   timer=undefined;epoch++;inflight.clear();pending.clear();scope=undefined;authSub?.unsubscribe();authSub=undefined
  }
 }
}
