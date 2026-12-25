'use client'

import {useEffect,useRef,useState} from 'react'
import {readAppearance,subscribeAppearance} from '@/lib/nova-appearance'
import {NOVA_SURPRISES_ENABLED,chooseSurprise,cooldownReady,SURPRISE_KEY,SURPRISE_DELAY_MS,SURPRISE_DURATION_MS,MASCOT_VISITOR_DURATION_MS,MASCOT_SURPRISES_ENABLED,MASCOT_SURPRISES,type Surprise,type SurpriseLocation} from '@/lib/nova-surprises'

/** Only mounted on decorative surfaces; never in the reader or Writer. */
export function NovaQuietSurprise({location,paused=false}:{location:SurpriseLocation;paused?:boolean}){
 const slot=useRef<HTMLSpanElement>(null)
 const attempted=useRef(false)
 const [effect,setEffect]=useState<Surprise|null>(null),[ready,setReady]=useState(false)
 const enabled=NOVA_SURPRISES_ENABLED&&(location==='home'?!MASCOT_SURPRISES_ENABLED:location==='landing'||MASCOT_SURPRISES_ENABLED)
 useEffect(()=>{
  if(!enabled||paused||!slot.current||!('IntersectionObserver' in window)){setEffect(null);return}
  const media=window.matchMedia('(prefers-reduced-motion: reduce)')
  const network=(navigator as Navigator&{connection?:EventTarget&{saveData?:boolean}}).connection
  let visible=false,disposed=false,wait:number|undefined,finish:number|undefined
  function allowed(){
   const profile=readAppearance()
   return !disposed&&visible&&!document.hidden&&!media.matches&&!network?.saveData&&profile.effects==='full'&&profile.surprises&&profile.palette!=='contrast'
  }
  function stop(){
   window.clearTimeout(wait);window.clearTimeout(finish);wait=undefined;finish=undefined
   setEffect(null);setReady(false)
  }
  function attempt(){
   wait=undefined
   if(!allowed()||attempted.current)return
   attempted.current=true
   const kind=chooseSurprise(Math.random(),location,MASCOT_SURPRISES_ENABLED)
   if(!kind)return
   const claim=()=>{
    if(!allowed())return
    try{
     const now=Date.now()
     if(!cooldownReady(localStorage.getItem(SURPRISE_KEY),now))return
     localStorage.setItem(SURPRISE_KEY,String(now))
    }catch{return} // Storage unavailable: fail closed, don't repeat indefinitely.
    setEffect(kind)
    finish=window.setTimeout(()=>{finish=undefined;setEffect(null);setReady(false)},MASCOT_SURPRISES.some(name=>name===kind)?MASCOT_VISITOR_DURATION_MS:SURPRISE_DURATION_MS)
   }
   // In supporting browsers, arbitrate simultaneous tabs before checking the cooldown.
   if(navigator.locks?.request){void navigator.locks.request('archive-nova-surprise',claim).catch(()=>{})}
   else claim()
  }
  function refresh(){
   if(!allowed()){stop();return}
   if(!attempted.current&&wait===undefined)wait=window.setTimeout(attempt,SURPRISE_DELAY_MS)
  }
  const observer=new IntersectionObserver(entries=>{visible=entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>=.75);refresh()},{threshold:[0,.75],rootMargin:'-64px 0px -48px 0px'})
  observer.observe(slot.current)
  const unsub=subscribeAppearance(refresh)
  media.addEventListener('change',refresh)
  network?.addEventListener('change',refresh)
  document.addEventListener('visibilitychange',refresh)
  return()=>{disposed=true;observer.disconnect();unsub();media.removeEventListener('change',refresh);network?.removeEventListener('change',refresh);document.removeEventListener('visibilitychange',refresh);stop()}
 },[paused,enabled,location])
 if(!enabled)return null
 return <span ref={slot} aria-hidden="true" className={'nova-surprise-slot nova-surprise-'+location+(MASCOT_SURPRISES_ENABLED?' nova-surprise-with-mascot':'')} data-surprise={effect??'none'} data-ready={ready?'true':'false'}>
  {effect&&MASCOT_SURPRISES.some(name=>name===effect)?<img key={effect} className="nova-surprise-mascot" src={'/nova-mascot/visit-'+effect.slice(7)+'.webp'} alt="" draggable={false} width={224} height={224} decoding="async" onLoad={()=>setReady(true)} onError={()=>{setEffect(null);setReady(false)}}/>:null}
  {effect==='comet'?<svg className="nova-surprise-art nova-surprise-comet" viewBox="0 0 100 44"><path d="M3 39Q34 37 77 12" stroke="currentColor" strokeWidth="1.3" opacity=".55" fill="none" strokeLinecap="round"/><path d="M47 34L78 11" stroke="currentColor" strokeWidth="2" fill="none" opacity=".8"/><path d="M82 2l2 8 8 2-8 2-2 8-2-8-8-2 8-2z" fill="currentColor"/></svg>:null}
  {effect==='cat'?<svg className="nova-surprise-art nova-surprise-cat" viewBox="0 0 100 44"><path d="M21 43H83" stroke="currentColor" strokeWidth="1.6" opacity=".65"/><path d="M37 42v-15l-3-15 13 8q10-5 20 0l13-8-4 15v15z" fill="currentColor"/><path d="M43 30h5m17 0h5" stroke="var(--nova-surprise-eye,#221727)" strokeLinecap="round" strokeWidth="2.5"/><path d="M55 34l3 2 3-2" fill="none" stroke="var(--nova-surprise-eye,#221727)" strokeWidth="1.4"/><path d="M36 38c-12 0-21-5-16-14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none"/></svg>:null}
  {effect==='book'?<svg className="nova-surprise-art nova-surprise-book" viewBox="0 0 100 44"><path d="M28 11q13-4 24 5 11-9 24-5v22q-13-4-24 5-11-9-24-5z" stroke="currentColor" strokeWidth="1.7" fill="none" strokeLinejoin="round"/><path d="M52 17v21M33 17l13 2m-13 4 13 2m12-6 13-2m-13 8 13-2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/><path d="M52 1l1.6 5.5L59 8l-5.4 1.6L52 15l-1.6-5.4L45 8l5.4-1.5zM84 1l1 4 4 1-4 1-1 4-1-4-4-1 4-1z" fill="currentColor"/></svg>:null}
 </span>
}
