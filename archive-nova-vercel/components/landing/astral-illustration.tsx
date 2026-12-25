'use client'

import type { UiMessage } from '@/lib/ui-dictionary'
import { useUiLocale } from '@/components/shared/ui-locale'

import { useEffect, useRef, useState } from 'react'
import { NovaQuietSurprise } from '@/components/shared/nova-quiet-surprise'

const SCENES=['book','writing','stack'] as const
type Scene=typeof SCENES[number]
const CAPTIONS:Record<Scene,UiMessage>={book:'A BIBLIOTECA ASTRAL',writing:'O PRIMEIRO RASCUNHO',stack:'INFINITAS HISTÓRIAS'}

export function AstralIllustration(){
 const { t } = useUiLocale()
  const stage=useRef<HTMLDivElement>(null)
 const [scene,setScene]=useState<Scene>('book'),[allowed,setAllowed]=useState(false),[visible,setVisible]=useState(false),[paused,setPaused]=useState(false)
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)')
  function update(){const mode=document.documentElement.dataset.novaEffects;setAllowed(!media.matches&&mode!=='off'&&mode!=='reduced');if(media.matches||mode==='off'||mode==='reduced')setScene('book')}
  const observer=new MutationObserver(update);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-nova-effects']});media.addEventListener('change',update);update()
  let inView=true
  function visibility(){setVisible(inView&&!document.hidden)}
  const io='IntersectionObserver'in window?new IntersectionObserver(entries=>{inView=entries.some(e=>e.isIntersecting);visibility()},{threshold:.12}):null
  if(stage.current)io?.observe(stage.current)
  document.addEventListener('visibilitychange',visibility);visibility()
  return()=>{observer.disconnect();media.removeEventListener('change',update);io?.disconnect();document.removeEventListener('visibilitychange',visibility)}
 },[])
 useEffect(()=>{
  if(!allowed||!visible||paused)return
  const timer=window.setInterval(()=>setScene(s=>SCENES[(SCENES.indexOf(s)+1)%SCENES.length]),5000)
  return()=>window.clearInterval(timer)
 },[allowed,visible,paused])
 return <div ref={stage} className="landing-v4-stage landing-astral-stage" data-hero-scene={scene} data-scene-motion={allowed&&visible&&!paused?'running':'paused'}>
  <div className="landing-astral-art" aria-hidden="true">
   <div className="landing-astral-halo"/><div className="landing-astral-ring ring-one"/><div className="landing-astral-ring ring-two"/>
   {Array.from({length:9},(_,i)=><i className={'landing-astral-star star-'+(i+1)} key={i}>✦</i>)}
   <div className="landing-astral-scene" key={scene}>
    {scene==='book'?<>
      <div className="landing-mini-book mini-one"><span>✧</span><small>{t("POESIA")}</small></div>
      <div className="landing-mini-book mini-two"><span>☾</span><small>{t("FICÇÃO")}</small></div>
      <div className="landing-mini-book mini-three"><span>✦</span><small>{t("CLÁSSICOS")}</small></div>
            <div className="landing-astral-book">
              <div className="landing-book-back" />
              <div className="landing-book-pages" /><div className="landing-book-page-edge" /><div className="landing-book-page-top" />
              <div className="landing-book-spine" />
              <div className="landing-book-cover">
                <span className="landing-book-corner corner-tl">✧</span><span className="landing-book-corner corner-tr">✧</span><span className="landing-book-corner corner-bl">✧</span><span className="landing-book-corner corner-br">✧</span>
                <span className="landing-book-emblem">✦</span>
                <span className="landing-book-title">{t("O ARQUIVO")}<br/>{t("DE")}<br/>{t("HISTÓRIAS")}</span>
                <span className="landing-book-rule" />
                <span className="landing-book-imprint">ARCHIVE NOVA</span>
              </div>
            </div>

    </>:scene==='writing'?<div className="landing-writing-scene">
      <div className="landing-paper paper-bottom"></div><div className="landing-paper paper-top"><span>{t("CAPÍTULO I")}</span><strong>{t("Era uma vez…")}</strong><i/><i/><i/><i/><i/><i/><i/><em>Archive Nova</em></div>
      <div className="landing-inkwell"><span/></div><div className="landing-fountain-pen"><b/><i/><span/></div>
      <div className="landing-pencil"><i/><b/></div>
    </div>:<div className="landing-book-stack">
      <div className="landing-stack-volume stack-bottom"><span>{t("CLÁSSICOS")}</span><i/></div><div className="landing-stack-volume stack-middle"><span>{t("FICÇÃO")}</span><i/></div><div className="landing-stack-volume stack-top"><span>{t("POESIA")}</span><i/></div><div className="landing-stack-tiny">✦</div>
    </div>}
   </div>
   <NovaQuietSurprise location="landing" paused={paused}/>
   <div className="landing-astral-caption">{t(CAPTIONS[scene])} <span>✧</span> ARCHIVE NOVA</div>
  </div>
  {allowed?<button className="landing-astral-pause" type="button" onClick={()=>setPaused(v=>!v)} aria-pressed={paused}>{paused?t("Retomar ilustração"):t("Pausar ilustração")}</button>:null}
 </div>
}
