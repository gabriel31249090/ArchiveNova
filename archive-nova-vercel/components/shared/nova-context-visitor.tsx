'use client'

import {useEffect,useRef,useState} from 'react'
import {readAppearance,subscribeAppearance} from '@/lib/nova-appearance'
import {cooldownReady,SURPRISE_DELAY_MS,SURPRISE_KEY,MASCOT_VISITOR_DURATION_MS} from '@/lib/nova-surprises'
import {CONTEXT_CLIP,NOVA_CONTEXT_VISITS_ENABLED,chooseContextVisit,rectanglesOverlap,type ContextVisit} from '@/lib/nova-context-visits'

/** Only the empty, context-specific decorative clearance is eligible. */
function safePlacement(slot:HTMLElement,kind:ContextVisit){
 const rect=slot.getBoundingClientRect()
 if(rect.width<=0||rect.height<=0||rect.left<0||rect.right>window.innerWidth+1||rect.top<0||rect.bottom>window.innerHeight+1)return false
 if(document.querySelector('dialog[open],[role="dialog"][aria-modal="true"]'))return false
 if(kind==='logo'){
  const letter=slot.parentElement
  if(!letter?.classList.contains('nova-brand-letter'))return false
  const letterRect=letter.getBoundingClientRect()
  return rect.bottom<=letterRect.top+8
 }
 if(kind==='reader'){
  const paper=slot.parentElement
  if(!paper?.classList.contains('public-chapter-paper'))return false
  const header=paper.querySelector(':scope>header')
  return Boolean(header&&rect.bottom<=header.getBoundingClientRect().top)
 }
 const label=slot.parentElement,card=label?.closest('.sponsored-card')
 if(!label?.classList.contains('sponsored-label')||!card)return false
 const bounds=card.getBoundingClientRect()
 if(rect.left<bounds.left+1||rect.right>bounds.right-1||rect.top<bounds.top+1||rect.bottom>bounds.bottom-1)return false
 const content=card.querySelector(':scope>a')
 return Boolean(content&&!rectanglesOverlap(rect,content.getBoundingClientRect())&&
  ![...label.children].some(child=>child!==slot&&rectanglesOverlap(rect,child.getBoundingClientRect())))
}

/**
 * Noninteractive actor, reserved to an existing blank logo/ad/reader margin.
 * Media is absent from the DOM until eligible and on-screen; no WebGL, text
 * overlays, analytics, or layout movement. Same cooldown as quiet surprises.
 */
export function NovaContextVisitor({kind,paused=false}:{kind:ContextVisit;paused?:boolean}){
 const slot=useRef<HTMLSpanElement>(null)
 const attempted=useRef(false)
 const [active,setActive]=useState(false),[ready,setReady]=useState(false)
 useEffect(()=>{
  const element=slot.current
  if(!NOVA_CONTEXT_VISITS_ENABLED||paused||!element||!('IntersectionObserver' in window)){
   setActive(false);setReady(false);return
  }
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
  const network=(navigator as Navigator&{connection?:EventTarget&{saveData?:boolean}}).connection
  let visible=false,disposed=false,wait:number|undefined,watchdog:number|undefined
  function allowed(){
   const profile=readAppearance()
   return !disposed&&visible&&!document.hidden&&!motion.matches&&!network?.saveData&&
    profile.effects==='full'&&profile.surprises&&profile.palette!=='contrast'&&safePlacement(element!,kind)
  }
  function stop(){
   window.clearTimeout(wait);window.clearTimeout(watchdog);wait=undefined;watchdog=undefined
   setActive(false);setReady(false)
  }
  function attempt(){
   wait=undefined
   if(!allowed()||attempted.current)return
   attempted.current=true
   if(!chooseContextVisit(kind,Math.random()))return
   const claim=()=>{
    if(!allowed())return
    try{
     const now=Date.now()
     if(!cooldownReady(localStorage.getItem(SURPRISE_KEY),now))return
     localStorage.setItem(SURPRISE_KEY,String(now))
    }catch{return} // Fail closed rather than replay indefinitely.
    setActive(true)
    // Bound an unexpectedly slow or failed asset as well as finished animation.
    watchdog=window.setTimeout(stop,5000)
   }
   if(navigator.locks?.request)void navigator.locks.request('archive-nova-surprise',claim).catch(()=>{})
   else claim()
  }
  function refresh(){
   if(!allowed()){stop();return}
   if(!attempted.current&&wait===undefined)wait=window.setTimeout(attempt,SURPRISE_DELAY_MS)
  }
  const observer=new IntersectionObserver(entries=>{
   visible=entries.some(entry=>entry.target===element&&entry.isIntersecting&&entry.intersectionRatio>=.95)
   refresh()
  },{threshold:[0,.95],rootMargin:kind==='logo'?'0px':'-70px 0px -64px 0px'})
  observer.observe(element)
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(refresh):null
  if(resize){resize.observe(element);if(element.parentElement)resize.observe(element.parentElement)}
  const unsub=subscribeAppearance(refresh)
  motion.addEventListener('change',refresh);network?.addEventListener('change',refresh)
  document.addEventListener('visibilitychange',refresh);document.addEventListener('focusin',refresh)
  window.addEventListener('resize',refresh)
  return()=>{
   disposed=true;observer.disconnect();resize?.disconnect();unsub()
   motion.removeEventListener('change',refresh);network?.removeEventListener('change',refresh)
   document.removeEventListener('visibilitychange',refresh);document.removeEventListener('focusin',refresh)
   window.removeEventListener('resize',refresh);stop()
  }
 },[kind,paused])
 useEffect(()=>{
  if(!ready||!active)return
  const end=window.setTimeout(()=>{setActive(false);setReady(false)},MASCOT_VISITOR_DURATION_MS)
  return()=>window.clearTimeout(end)
 },[ready,active])
 if(!NOVA_CONTEXT_VISITS_ENABLED||paused)return null
 return <span ref={slot} className={'nova-context-visitor nova-context-'+kind} aria-hidden="true" data-context-visit={kind}
  data-active={active?'true':'false'} data-ready={ready?'true':'false'}>
  {active?<img key={kind} src={'/nova-mascot/visit-'+CONTEXT_CLIP[kind]+'.webp'} alt="" width={224} height={224}
   draggable={false} decoding="async" loading="lazy" onLoad={()=>setReady(true)} onError={()=>{setActive(false);setReady(false)}}/>:null}
 </span>
}

/** Split one glyph without changing the wordmark's accessible text or spacing. */
export function NovaWordmark({paused=false,disabled=false}:{paused?:boolean;disabled?:boolean}){
 if(!NOVA_CONTEXT_VISITS_ENABLED||disabled)return <>Archive Nova</>
 return <>Archive <span className="nova-brand-letter">N<NovaContextVisitor kind="logo" paused={paused}/></span>ova</>
}
