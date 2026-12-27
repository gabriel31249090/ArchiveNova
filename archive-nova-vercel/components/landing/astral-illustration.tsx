'use client'

import type { UiMessage } from '@/lib/ui-dictionary'
import { useUiLocale } from '@/components/shared/ui-locale'

import { useEffect, useRef, useState } from 'react'
import { NovaQuietSurprise } from '@/components/shared/nova-quiet-surprise'
import {LandingBookModel,type LandingBookPhase} from './landing-book-model'
import '../../app/nova-blender-hero.css'

const SCENES=['book','writing','stack'] as const
type Scene=typeof SCENES[number]
const CAPTIONS:Record<Scene,UiMessage>={book:'A BIBLIOTECA ASTRAL',writing:'O PRIMEIRO RASCUNHO',stack:'INFINITAS HISTÓRIAS'}

export function AstralIllustration(){
 const { t,locale } = useUiLocale()
 const en=locale==='en'
  const stage=useRef<HTMLDivElement>(null)
 const [scene,setScene]=useState<Scene>('book'),[allowed,setAllowed]=useState(false),[visible,setVisible]=useState(false),[paused,setPaused]=useState(false),[bookOpen,setBookOpen]=useState(false),[simplified,setSimplified]=useState(false),[bookPhase,setBookPhase]=useState<LandingBookPhase>('poster')
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)')
  function update(){const mode=document.documentElement.dataset.novaEffects;setSimplified(mode==='off');setAllowed(!media.matches&&mode!=='off'&&mode!=='reduced');if(media.matches||mode==='off'||mode==='reduced')setScene('book')}
  const observer=new MutationObserver(update);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-nova-effects']});media.addEventListener('change',update);update()
  let inView=true
  function visibility(){setVisible(inView&&!document.hidden)}
  const io='IntersectionObserver'in window?new IntersectionObserver(entries=>{inView=entries.some(e=>e.isIntersecting);visibility()},{threshold:.12}):null
  if(stage.current)io?.observe(stage.current)
  document.addEventListener('visibilitychange',visibility);visibility()
  return()=>{observer.disconnect();media.removeEventListener('change',update);io?.disconnect();document.removeEventListener('visibilitychange',visibility)}
 },[])
 useEffect(()=>{
  if(!allowed||!visible||paused||bookOpen)return
  const timer=window.setInterval(()=>setScene(s=>SCENES[(SCENES.indexOf(s)+1)%SCENES.length]),5000)
  return()=>window.clearInterval(timer)
 },[allowed,visible,paused,bookOpen])
 return <div ref={stage} className="landing-v4-stage landing-astral-stage" data-hero-scene={scene} data-scene-motion={allowed&&visible&&!paused&&!bookOpen?'running':'paused'}>
  <div className="landing-astral-art" aria-hidden={bookOpen&&bookPhase==='ready'?undefined:true}>
   <div className="landing-astral-halo" aria-hidden="true"/><div className="landing-astral-ring ring-one" aria-hidden="true"/><div className="landing-astral-ring ring-two" aria-hidden="true"/>
   {Array.from({length:9},(_,i)=><i className={'landing-astral-star star-'+(i+1)} key={i} aria-hidden="true">✦</i>)}
   <div className="landing-astral-scene" key={scene}>
    {scene==='book'?<LandingBookModel opened={bookOpen} visible={visible} simplified={simplified&&!bookOpen} onPhase={setBookPhase}/>:scene==='writing'?<div className="landing-writing-scene">
      <div className="landing-paper paper-bottom"></div><div className="landing-paper paper-top"><span>{t("CAPÍTULO I")}</span><strong>{t("Era uma vez…")}</strong><i/><i/><i/><i/><i/><i/><i/><em>Archive Nova</em></div>
      <div className="landing-inkwell"><span/></div><div className="landing-fountain-pen"><b/><i/><span/></div>
      <div className="landing-pencil"><i/><b/></div>
    </div>:<div className="landing-book-stack">
      <div className="landing-stack-volume stack-bottom"><span>{t("CLÁSSICOS")}</span><i/></div><div className="landing-stack-volume stack-middle"><span>{t("FICÇÃO")}</span><i/></div><div className="landing-stack-volume stack-top"><span>{t("POESIA")}</span><i/></div><div className="landing-stack-tiny">✦</div>
    </div>}
   </div>
   <NovaQuietSurprise location="landing" paused={paused||bookOpen}/>
   <div className="landing-astral-caption" aria-hidden={bookOpen&&bookPhase==='ready'?true:undefined}>{t(CAPTIONS[scene])} <span>✧</span> ARCHIVE NOVA</div>
  </div>
  <button type="button" className="landing-blender-open" aria-pressed={bookOpen} aria-controls={scene==='book'?'landing-hero-book-model':undefined} onClick={()=>{if(bookOpen){setBookOpen(false);setBookPhase('poster')}else{setScene('book');setBookOpen(true)}}}>{bookOpen?(en?'Return to illustration':'Voltar à ilustração'):(en?'Explore 3D books':'Explorar livros em 3D')}</button>
  {bookOpen&&(bookPhase==='loading'||bookPhase==='error')?<span className="landing-blender-status" role="status">{bookPhase==='error'?(en?'3D unavailable. The Blender illustration remains visible.':'3D indisponível. A ilustração do Blender continua visível.'):(en?'Loading 3D model…':'Carregando modelo 3D…')}</span>:null}
  {allowed&&!bookOpen?<button className="landing-astral-pause" type="button" onClick={()=>setPaused(v=>!v)} aria-pressed={paused}>{paused?t("Retomar ilustração"):t("Pausar ilustração")}</button>:null}
 </div>
}
