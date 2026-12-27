'use client'

import { useUiLocale, UiLanguageSwitch } from '@/components/shared/ui-locale'
import {useEffect,useRef,useState} from 'react'
import Link from 'next/link'
import {NovaMascotScenes} from './nova-mascot-scenes'
type Viewer=HTMLElement&{animationName:string;availableAnimations:string[];play:(options?:{repetitions?:number})=>void;pause:()=>void;currentTime:number;loaded:boolean;src:string|null;cameraOrbit:string;cameraTarget:string;jumpCameraToGoal?:()=>void}
const CLIPS:Record<string,string>={'idle-free':'Descanso','walk':'Caminhada','sit':'Sentado','wave':'Aceno','bow':'Reverência','jump':'Pulo','delight':'Comemoração','run-circle':'Corrida circular','read-context':'Ler livro','recommend':'Mostrar livro','retrieve':'Retirar livro','sleepy':'Cochilar','lost':'Procurar caminho','writing-note':'Escrever nota','paper-note':'Consultar papel'}
const POSTER='/nova-mascot/mascot.webp',MODEL='/nova-mascot/mascot.glb'
const VIEWER_ATTRIBUTES:Record<string,string>={poster:POSTER,alt:'Mascote do Archive Nova em 3D. Use o toque, o mouse ou as setas para girar.','camera-controls':'','touch-action':'pan-y','camera-orbit':'-16deg 75deg 8.6m','min-camera-orbit':'auto auto 4m','max-camera-orbit':'auto auto 13m','camera-target':'0.0m 1.50m 0m','field-of-view':'32deg',exposure:'0.83','interaction-prompt':'none','shadow-intensity':'0.35','environment-image':'neutral','animation-name':'idle-free','animation-crossfade-duration':'0',loading:'eager',reveal:'auto','disable-pan':'','aria-label':'Modelo 3D interativo do mascote'}
// A weak, browser-only slot does not keep a detached model alive. It allows
// a new gallery mount during SPA navigation to reuse a still-cached element
// instead of creating another detached shadow tree on every visit.
let reusableViewer:WeakRef<Viewer>|null=null
// The viewer caches failed URL loads as well as successful ones. Only an
// explicit user retry can change the local asset cache key, and at most twice
// in a page session. Never poll the model or reload it automatically.
let modelSource=MODEL,failedModelSource:string|null=null,modelRetries=0
const MAX_MODEL_RETRIES=2
function prepareExplicitRetry(){
 if(failedModelSource!==modelSource)return true
 if(modelRetries>=MAX_MODEL_RETRIES)return false
 modelSource=MODEL+'?retry='+String(++modelRetries);failedModelSource=null
 return true
}
// Modern model-viewer needs WebGL 2. The explicit preview action is a
// suitable time to check it, without starting a heavy renderer for everyone.
function supportsModelWebGL(){
 try{
  const canvas=document.createElement('canvas')
  const context=canvas.getContext('webgl2')
  if(!context||context.isContextLost())return false
  context.getExtension('WEBGL_lose_context')?.loseContext()
  return true
 }catch{return false}
}
function acquireViewer(){
 const cached=reusableViewer?.deref();reusableViewer=null
 if(cached&&!cached.isConnected)return cached
 const el=document.createElement('model-viewer') as Viewer
 for(const [key,value] of Object.entries(VIEWER_ATTRIBUTES))el.setAttribute(key,value)
 return el
}
export function NovaMascotViewer(){
  const { t } = useUiLocale()

 const stage=useRef<HTMLDivElement>(null),host=useRef<HTMLDivElement>(null),viewer=useRef<Viewer|null>(null)
 const openButton=useRef<HTMLButtonElement>(null),closeButton=useRef<HTMLButtonElement>(null),focusRequest=useRef<'open'|'close'|null>(null)
 const [opened,setOpened]=useState(false),[moduleReady,setModuleReady]=useState(false),[loaded,setLoaded]=useState(false),[error,setError]=useState(false)
 const [visible,setVisible]=useState(false),[foreground,setForeground]=useState(true),[allowed,setAllowed]=useState(false),[playing,setPlaying]=useState(false),[clip,setClip]=useState('idle-free'),[chosen,setChosen]=useState('idle-free')
 const active=opened&&moduleReady&&visible&&foreground&&!error
 useEffect(()=>{
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)'),connection=(navigator as Navigator&{connection?:EventTarget&{saveData?:boolean}}).connection
  const update=()=>{const mode=document.documentElement.dataset.novaEffects;setForeground(!document.hidden);setAllowed(!motion.matches&&!connection?.saveData&&mode!=='reduced'&&mode!=='off'&&!document.hidden)}
  const io=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>setVisible(entries.some(e=>e.isIntersecting)),{threshold:.05}):null
  if(stage.current&&io)io.observe(stage.current);else setVisible(true)
  const observer=new MutationObserver(update);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-nova-effects']})
  motion.addEventListener('change',update);connection?.addEventListener('change',update);document.addEventListener('visibilitychange',update);update()
  return()=>{io?.disconnect();observer.disconnect();motion.removeEventListener('change',update);connection?.removeEventListener('change',update);document.removeEventListener('visibilitychange',update)}
 },[])
 useEffect(()=>{
  if(!opened||moduleReady||error)return
  let active=true
  void import('@google/model-viewer').then(()=>{if(active)setModuleReady(true)}).catch(()=>{if(active)setError(true)})
  return()=>{active=false}
 },[opened,moduleReady,error])
 useEffect(()=>{const target=focusRequest.current;focusRequest.current=null;if(target)(target==='open'?openButton.current:closeButton.current)?.focus({preventScroll:true})},[opened])
 useEffect(()=>{
  if(!visible||!foreground||!allowed){viewer.current?.pause();setPlaying(false)}
 },[visible,foreground,allowed])
 useEffect(()=>{
  if(!active){setLoaded(false);return}
  const container=host.current;if(!container)return
  // Reuse one custom element per mounted gallery. Detaching it unregisters
  // the library's scene/animation loop; clearing src also releases the scene.
  let el=viewer.current
  if(!el){el=acquireViewer();viewer.current=el}
  const source=modelSource
  const onLoad=()=>{if(failedModelSource===source)failedModelSource=null;el.animationName='idle-free';el.currentTime=0;el.pause();el.cameraOrbit=VIEWER_ATTRIBUTES['camera-orbit'];el.cameraTarget=VIEWER_ATTRIBUTES['camera-target'];el.jumpCameraToGoal?.();setClip('idle-free');setChosen('idle-free');setLoaded(true)}
  const onError=()=>{failedModelSource=source;setError(true);setLoaded(false);setPlaying(false)}
  const done=()=>setPlaying(false)
  el.addEventListener('load',onLoad);el.addEventListener('error',onError);el.addEventListener('finished',done)
  container.appendChild(el);el.src=source
  return()=>{el.pause();el.removeEventListener('load',onLoad);el.removeEventListener('error',onError);el.removeEventListener('finished',done);el.src=null;el.remove()}
 },[active])
 useEffect(()=>()=>{const el=viewer.current;viewer.current=null;if(el){el.pause();el.src=null;el.remove();if(typeof WeakRef==='function')reusableViewer=new WeakRef(el)}},[])
 function play(name:string){
  const el=viewer.current;if(!el||!active||!loaded||!allowed||!el.availableAnimations.includes(name))return
  el.animationName=name;el.currentTime=0;el.play({repetitions:1});setClip(name);setPlaying(true)
 }
 function open(){focusRequest.current='close';setOpened(true);if(!supportsModelWebGL()||!prepareExplicitRetry())setError(true)}
 function retry(){if(!prepareExplicitRetry())return;setError(false);setLoaded(false);closeButton.current?.focus({preventScroll:true})}
 function close(){focusRequest.current='open';const el=viewer.current;if(active&&el?.isConnected&&!el.loaded)failedModelSource=modelSource;el?.pause();setOpened(false);setLoaded(false);setPlaying(false);setError(false)}
 return <main className="nova-mascot-page">
  <div className="nova-mascot-copy"><UiLanguageSwitch/><p className="eyebrow">{t("Archive Nova · Identidade")}</p><h1>{t("O pequeno guardião de histórias.")}</h1><p>Com seu livro, capuz e estrela, o mascote representa todos os mundos que encontram lugar no arquivo. O modelo 3D só carrega quando você escolher.</p><Link className="ghost-button" href="/">{t("← Voltar ao Archive Nova")}</Link></div>
  <section className="nova-mascot-gallery" aria-label="Prévia do mascote">
   <div id="nova-mascot-model-stage" className="nova-mascot-stage" data-loaded={loaded} ref={stage}>
    <div ref={host} hidden={!active} style={{position:'absolute',inset:0}} aria-hidden={!active}/>
    {!active||!loaded?<img src={POSTER} width={512} height={512} alt="Mascote do Archive Nova em pé, em descanso" decoding="async" style={{pointerEvents:'none'}}/>:null}
   </div>
   {!opened?<button ref={openButton} type="button" className="primary-button" aria-controls="nova-mascot-model-stage" aria-expanded={false} onClick={open}>{t("Carregar modelo 3D")}</button>:<div className="nova-mascot-controls"><button ref={closeButton} type="button" className="secondary-button" aria-controls="nova-mascot-model-stage" aria-expanded={true} onClick={close}>{t("Voltar à imagem leve")}</button>{!loaded&&!error?<span role="status">{visible&&foreground?'Carregando modelo…':'Prévia pausada fora da tela.'}</span>:null}</div>}
   {opened&&error?<div className="nova-mascot-controls nova-mascot-fallback"><p role="status">O visualizador 3D não está disponível neste dispositivo. A imagem permanece acessível.{failedModelSource===modelSource&&modelRetries>=MAX_MODEL_RETRIES?' Recarregue a página se quiser tentar novamente.':''}</p>{failedModelSource===modelSource&&modelRetries<MAX_MODEL_RETRIES?<button type="button" className="ghost-button" onClick={retry}>{t("Tentar novamente")}</button>:null}</div>:null}
   {active&&loaded?<div className="nova-mascot-controls nova-mascot-clip-picker" role="group" aria-label="Animações do mascote">
     <label htmlFor="nova-model-clip">{t("Animação 3D")}<select id="nova-model-clip" value={chosen} onChange={event=>setChosen(event.target.value)}>
      <optgroup label="Movimento">{['idle-free','walk','sit','wave','bow','jump','delight','run-circle'].map(key=><option key={key} value={key}>{CLIPS[key]}</option>)}</optgroup>
      <optgroup label="Livros e objetos">{['read-context','recommend','retrieve','writing-note','paper-note'].map(key=><option key={key} value={key}>{CLIPS[key]}</option>)}</optgroup>
      <optgroup label="Expressões">{['sleepy','lost'].map(key=><option key={key} value={key}>{CLIPS[key]}</option>)}</optgroup>
     </select></label><button type="button" className="secondary-button" aria-pressed={playing&&clip===chosen} disabled={!allowed} onClick={()=>play(chosen)}>{t("Reproduzir")}</button><button type="button" className="ghost-button" disabled={!playing} onClick={()=>{viewer.current?.pause();setPlaying(false)}}>{t("Pausar")}</button>
    </div>:null}
   {active&&loaded&&!allowed?<small>{t("Movimento reduzido ou economia de dados estão ativos; você pode girar o modelo manualmente.")}</small>:null}
   <small>{t("Imagem estática por padrão. O modelo e seu renderizador só são carregados por sua escolha; não há reprodução automática.")}</small>
  </section>
  <NovaMascotScenes/>
  <section className="nova-mascot-future"><h2>🧸 Nova Plushie</h2><p>{t("Uma versão de pelúcia do nosso mascote está planejada para o futuro. Ainda não está disponível para compra.")}</p></section>
 </main>
}
