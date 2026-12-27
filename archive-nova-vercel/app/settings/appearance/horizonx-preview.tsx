'use client'

import {Component,lazy,Suspense,useEffect,useRef,useState,type ReactNode} from 'react'
import {useUiLocale} from '@/components/shared/ui-locale'
import type {Effects} from '@/lib/nova-appearance'
import './horizonx-preview.css'

const Plasma=lazy(()=>import('@/components/horizonx-drops/plasma-orb'))
const Eclipse=lazy(()=>import('@/components/horizonx-drops/ember-eclipse'))
type Scene='orb'|'eclipse'
class PreviewBoundary extends Component<{children:ReactNode;fallback:ReactNode},{failed:boolean}>{
 state={failed:false}
 static getDerivedStateFromError(){return{failed:true}}
 render(){return this.state.failed?this.props.fallback:this.props.children}
}
function StaticPreview({scene}:{scene:Scene}){return <div className={'nova-horizon-static '+scene} aria-hidden="true"><span/></div>}
export function HorizonXPreview({effects}:{effects:Effects}){
 const {locale}=useUiLocale(),en=locale==='en',tr=(a:string,b:string)=>en?a:b
 const [scene,setScene]=useState<Scene>('orb'),[active,setActive]=useState(false),[allowed,setAllowed]=useState(false),[visible,setVisible]=useState(false),[unavailable,setUnavailable]=useState(false)
 const stage=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  const connection=(navigator as Navigator&{connection?:EventTarget&{saveData?:boolean}}).connection
  const sync=()=>{setAllowed(!motion.matches&&!connection?.saveData&&!document.hidden)}
  sync();motion.addEventListener('change',sync);connection?.addEventListener('change',sync);document.addEventListener('visibilitychange',sync)
  return()=>{motion.removeEventListener('change',sync);connection?.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync)}
 },[])
 useEffect(()=>{
  if(!stage.current)return
  if(typeof IntersectionObserver!=='function'){setVisible(true);return}
  const observer=new IntersectionObserver(entries=>setVisible(entries.some(entry=>entry.isIntersecting)),{threshold:.1})
  observer.observe(stage.current);return()=>observer.disconnect()
 },[])
 useEffect(()=>{if(!allowed||effects!=='full')setActive(false)},[allowed,effects])
 useEffect(()=>{
  if(!active||!stage.current)return
  const sync=()=>{if(stage.current?.querySelector('[data-fallback]')){setUnavailable(true);setActive(false)}}
  const observer=new MutationObserver(sync);observer.observe(stage.current,{subtree:true,childList:true,attributes:true,attributeFilter:['data-fallback']});sync()
  return()=>observer.disconnect()
 },[active,scene])
 const canPlay=allowed&&effects==='full'
 const playing=active&&canPlay&&visible
 return <section className="nova-appearance-panel nova-horizon-panel" aria-labelledby="nova-horizon-title">
  <div className="nova-horizon-info">
   <p className="eyebrow">Nova Experience · {tr('Visual lab','Laboratório visual')}</p>
   <h2 id="nova-horizon-title">{tr('Explore the cosmos','Explore o cosmos')}</h2>
   <p>{tr('Try two ambient effects from the free HorizonX Drops collection. Previews are local and do not affect reading, writing or your saved wallpaper.','Experimente dois efeitos de ambiente da coleção gratuita HorizonX Drops. As prévias são locais e não alteram a leitura, escrita ou seu papel de parede salvo.')}</p>
  </div>
  <div className="nova-horizon-controls">
   <div className="nova-appearance-choice" role="group" aria-label={tr('Visual effect','Efeito visual')}>
    <button type="button" aria-pressed={scene==='orb'} onClick={()=>{setScene('orb');setUnavailable(false)}}>{tr('Astral orb','Orbe astral')}</button>
    <button type="button" aria-pressed={scene==='eclipse'} onClick={()=>{setScene('eclipse');setUnavailable(false)}}>{tr('Solar eclipse','Eclipse solar')}</button>
   </div>
   <button type="button" className="primary-button nova-horizon-toggle" disabled={!canPlay} aria-pressed={active&&canPlay} onClick={()=>{setUnavailable(false);setActive(value=>!value)}}>{active&&canPlay?tr('Stop preview','Parar prévia'):tr('Animate preview','Animar prévia')}</button>
  </div>
  <div ref={stage} className="nova-horizon-stage" data-scene={scene} data-active={playing?'true':'false'} aria-hidden="true">
   <StaticPreview scene={scene}/>
   {playing?<div className="nova-horizon-render"><PreviewBoundary key={scene} fallback={<StaticPreview scene={scene}/>}><Suspense fallback={<StaticPreview scene={scene}/>}>
    {scene==='orb'?<Plasma size={.73} background="#100d1c" center="#fff5ec" glass="#23192e" rim="#e7a2d2" plasma="#b767e6" accent="#ffdb9e" detail="balanced" glow={.7} energy={.4} speed={.6} interactive={false}/>:<Eclipse size={.30} background="#100d1c" disc="#1b1329" flames={.85} embers={.45} ripples={.4} speed={.65} interactive={false}/>}
   </Suspense></PreviewBoundary></div>:null}
  </div>
  <p className="nova-horizon-status" role="status">{!canPlay?tr('Static preview: reduced motion, data saving or visual effects settings are active.','Prévia estática: movimento reduzido, economia de dados ou configuração de efeitos ativos.'):unavailable?tr('Graphics acceleration unavailable; the static preview remains.','Aceleração gráfica indisponível; a prévia estática continua.'):active?tr('Animation only runs while visible; stop anytime.','A animação só roda enquanto visível; pare a qualquer momento.'):tr('Static by default. Animation loads only when requested.','Estático por padrão. A animação só carrega quando solicitada.')}</p>
  <small className="nova-horizon-credit">HorizonX Drops · {tr('free licensed components','componentes gratuitos licenciados')}</small>
 </section>
}
