'use client'
import {useEffect,useRef,useState} from 'react'
import {requestVisibleCover,WORK_COVER_CARDS_ENABLED} from '@/lib/nova-cover-card-manifest'
/** The adjacent title is the accessible name. No duplicate image alt or
 * clickable nested control; the same card/link opens the work. */
export function WorkCoverThumb({id}:{id:string}){
 const root=useRef<HTMLSpanElement>(null)
 const [available,setAvailable]=useState(false)
 useEffect(()=>{
  setAvailable(false)
  if(!WORK_COVER_CARDS_ENABLED||!root.current)return
  let unsubscribe:(()=>void)|undefined,observer:IntersectionObserver|undefined,alive=true
  const visible=()=>{if(!alive||unsubscribe)return;observer?.disconnect();unsubscribe=requestVisibleCover(id,value=>{if(alive)setAvailable(value)})}
  if(typeof IntersectionObserver==='undefined')visible()
  else{observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting))visible()},{rootMargin:'160px 0px'});observer.observe(root.current)}
  return()=>{alive=false;observer?.disconnect();unsubscribe?.()}
 },[id])
 if(!WORK_COVER_CARDS_ENABLED)return null
 return <span className="nova-work-thumb" ref={root} aria-hidden="true">
  <span className="nova-work-thumb-placeholder">✦</span>
  {available?<img src={'/api/work-covers/'+encodeURIComponent(id)+'/front?variant=thumb'} alt="" loading="lazy" decoding="async" width={360} height={540} onError={()=>setAvailable(false)}/>:null}
 </span>
}
