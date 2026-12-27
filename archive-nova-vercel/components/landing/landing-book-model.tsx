'use client'

import {useEffect,useRef,useState} from 'react'
import {useUiLocale} from '@/components/shared/ui-locale'

export type LandingBookPhase='poster'|'loading'|'ready'|'error'
const MODEL='/nova-3d/hero-book.glb'
const POSTER='/nova-3d/hero-book-900.webp'
const SMALL='/nova-3d/hero-book-540.webp'
const SOLO='/nova-3d/hero-book-solo.webp'

function supportsWebGL(){
 try{
  const canvas=document.createElement('canvas'),context=canvas.getContext('webgl2')
  if(!context||context.isContextLost())return false
  context.getExtension('WEBGL_lose_context')?.loseContext()
  return true
 }catch{return false}
}
export function LandingBookModel({opened,visible,simplified,onPhase}:{opened:boolean;visible:boolean;simplified:boolean;onPhase:(phase:LandingBookPhase)=>void}){
 const {locale}=useUiLocale(),en=locale==='en'
 const host=useRef<HTMLDivElement>(null)
 const [phase,setPhase]=useState<LandingBookPhase>('poster')
 const label=en?'Archive Nova book collection. Rotate the 3D model with the mouse, touch or keyboard.':'Coleção de livros Archive Nova. Gire o modelo 3D com mouse, toque ou teclado.'
 const labelRef=useRef(label);labelRef.current=label
 useEffect(()=>{
  let current=true,failedOnce=false,viewer:HTMLElement|null=null,timer:number|undefined
  const update=(next:LandingBookPhase)=>{if(current){setPhase(next);onPhase(next)}}
  if(!opened||!visible){update('poster');return()=>{current=false}}
  if(!supportsWebGL()){update('error');return()=>{current=false}}
  update('loading')
  const failed=()=>{if(current&&!failedOnce){failedOnce=true;viewer?.remove();window.clearTimeout(timer);update('error')}}
  const loaded=()=>{if(current&&!failedOnce){window.clearTimeout(timer);viewer?.setAttribute('tabindex','0');update('ready')}}
  timer=window.setTimeout(failed,12000)
  void import('@google/model-viewer').then(()=>{
   if(!current||failedOnce||!host.current)return
   viewer=document.createElement('model-viewer')
   for(const [key,value] of Object.entries({
    src:MODEL,poster:POSTER,alt:labelRef.current,'aria-label':labelRef.current,tabindex:'-1',
    'camera-controls':'','camera-orbit':'16deg 74deg auto','camera-target':'auto auto auto',
    'field-of-view':'30deg','min-camera-orbit':'auto 15deg auto','max-camera-orbit':'auto 165deg auto',
    'touch-action':'pan-y','disable-pan':'','interaction-prompt':'none','environment-image':'neutral',
    exposure:'1.05','shadow-intensity':'0',loading:'eager',reveal:'auto',
   }))viewer.setAttribute(key,value)
   viewer.addEventListener('load',loaded);viewer.addEventListener('error',failed)
   host.current.appendChild(viewer)
  }).catch(failed)
  return()=>{current=false;window.clearTimeout(timer);viewer?.removeEventListener('load',loaded);viewer?.removeEventListener('error',failed);viewer?.remove()}
 },[opened,visible,onPhase])
 useEffect(()=>{const viewer=host.current?.querySelector('model-viewer');if(viewer){viewer.setAttribute('alt',label);viewer.setAttribute('aria-label',label)}},[label])
 const showModel=opened&&visible&&phase==='ready'
 return <div className="landing-blender-book" id="landing-hero-book-model" data-book-phase={!opened||!visible?'poster':phase}>
  <div ref={host} className="landing-blender-book-viewer" data-ready={showModel} aria-hidden={!showModel}/>
  {!showModel?<picture className="landing-blender-book-poster">
   {!simplified?<source media="(max-width:720px)" srcSet={SMALL}/>:null}
   <img src={simplified?SOLO:POSTER} width={900} height={900} alt="" loading="eager" decoding="async" fetchPriority="high"/>
  </picture>:null}
 </div>
}
