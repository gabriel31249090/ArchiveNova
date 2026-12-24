'use client'
import {useEffect,useState,type RefObject} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {safeExternalUrl} from '@/lib/safe-external-url'
import {PROFILE_MEDIA_ENABLED} from './nova-profile-media'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
type AvatarRecord=Map<string,string|null>
/** Query only a bounded set of nearby visible author cards. No persistent or
 * shared cache, no animated variants and no legacy URL until allowed. */
export function useVisibleProfileAvatars(client:SupabaseClient,ids:string[],area:RefObject<HTMLElement|null>){
 const key=Array.from(new Set(ids.filter(id=>uuid.test(id)))).slice(0,40).sort().join(',')
 const [visible,setVisible]=useState(false),[epoch,setEpoch]=useState(0)
 const [result,setResult]=useState<{key:string;epoch:number;rows:AvatarRecord}|null>(null)
 useEffect(()=>{
  if(!PROFILE_MEDIA_ENABLED||!key||!area.current)return
  const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer?.disconnect()}},{rootMargin:'180px'}):null
  if(observer)observer.observe(area.current);else setVisible(true)
  return()=>observer?.disconnect()
 },[key,area])
 useEffect(()=>{
  if(!PROFILE_MEDIA_ENABLED||!key)return
  let initialized=false,scope:string|null
  const sub=client.auth.onAuthStateChange((_event,session)=>{
   const next=session?.user.id||null
   if(initialized&&next!==scope){setResult(null);setEpoch(e=>e+1)}
   scope=next;initialized=true
  }).data.subscription
  return()=>sub.unsubscribe()
 },[client,key])
 useEffect(()=>{
  if(!PROFILE_MEDIA_ENABLED||!visible||!key)return
  let active=true
  const requested=key.split(',')
  void (async()=>{try{
   const {data,error}=await client.rpc('nova_profile_avatar_manifest',{target_ids:requested})
   if(!active||error)return
   const rows:AvatarRecord=new Map();for(const row of data||[]){
    if(requested.includes(row.owner_id)&&(row.asset_id===null||uuid.test(row.asset_id)))rows.set(row.owner_id,row.asset_id)
   }
   setResult({key,epoch,rows})
  }catch{}})()
  return()=>{active=false}
 },[visible,key,epoch,client])
 return function avatarSource(id:string,legacy?:string|null){
  if(!PROFILE_MEDIA_ENABLED)return safeExternalUrl(legacy)
  if(result?.key!==key||result?.epoch!==epoch||!result.rows.has(id))return null
  const asset=result.rows.get(id)
  return asset?'/api/profile-media/'+encodeURIComponent(id)+'/avatar?variant=poster&v='+encodeURIComponent(asset):safeExternalUrl(legacy)
 }
}
