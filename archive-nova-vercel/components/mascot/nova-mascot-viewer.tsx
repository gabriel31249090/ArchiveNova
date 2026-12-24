'use client'
import {createElement,useEffect,useRef,useState} from 'react'
import Link from 'next/link'
import {NovaMascotScenes} from './nova-mascot-scenes'
type Viewer=HTMLElement&{animationName:string;availableAnimations:string[];play:(options?:{repetitions?:number})=>void;pause:()=>void;currentTime:number}
const CLIPS:Record<string,string>={'Em pe':'Em pé',Idle:'Descanso com livro',Aceno:'Aceno',Leitura:'Mostrar livro',Pulo:'Pulo'}
const POSTER='/nova-mascot/mascot.webp',MODEL='/nova-mascot/mascot.glb'
export function NovaMascotViewer(){
 const stage=useRef<HTMLDivElement>(null),viewer=useRef<Viewer|null>(null)
 const [opened,setOpened]=useState(false),[moduleReady,setModuleReady]=useState(false),[loaded,setLoaded]=useState(false),[error,setError]=useState(false)
 const [visible,setVisible]=useState(false),[allowed,setAllowed]=useState(false),[playing,setPlaying]=useState(false),[clip,setClip]=useState('Em pe')
 useEffect(()=>{
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)'),connection=(navigator as Navigator&{connection?:{saveData?:boolean}}).connection
  const update=()=>{const mode=document.documentElement.dataset.novaEffects;setAllowed(!motion.matches&&!connection?.saveData&&mode!=='reduced'&&mode!=='off'&&!document.hidden)}
  const io=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>setVisible(entries.some(e=>e.isIntersecting)),{threshold:.05}):null
  if(stage.current&&io)io.observe(stage.current);else setVisible(true)
  const observer=new MutationObserver(update);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-nova-effects']})
  motion.addEventListener('change',update);document.addEventListener('visibilitychange',update);update()
  return()=>{io?.disconnect();observer.disconnect();motion.removeEventListener('change',update);document.removeEventListener('visibilitychange',update)}
 },[])
 useEffect(()=>{
  if(!opened)return
  let active=true
  void import('@google/model-viewer').then(()=>{if(active)setModuleReady(true)}).catch(()=>{if(active)setError(true)})
  return()=>{active=false}
 },[opened])
 useEffect(()=>{
  if(!visible||!allowed){viewer.current?.pause();setPlaying(false)}
 },[visible,allowed])
 useEffect(()=>{
  if(!visible){setLoaded(false);return}
  if(!opened||!moduleReady)return
  const el=viewer.current;if(!el)return
  const onLoad=()=>{el.animationName='Em pe';el.pause();setClip('Em pe');setLoaded(true)}
  const onError=()=>{setError(true);setLoaded(false);setPlaying(false)}
  const done=()=>setPlaying(false)
  el.addEventListener('load',onLoad);el.addEventListener('error',onError);el.addEventListener('finished',done)
  return()=>{el.pause();el.removeEventListener('load',onLoad);el.removeEventListener('error',onError);el.removeEventListener('finished',done)}
 },[opened,moduleReady,visible])
 function play(name:string){
  const el=viewer.current;if(!el||!loaded||!allowed||!visible||!el.availableAnimations.includes(name))return
  el.animationName=name;el.currentTime=0;el.play({repetitions:1});setClip(name);setPlaying(true)
 }
 function close(){viewer.current?.pause();setOpened(false);setLoaded(false);setPlaying(false);setError(false)}
 return <main className="nova-mascot-page">
  <div className="nova-mascot-copy"><p className="eyebrow">Archive Nova · Identidade</p><h1>O pequeno guardião de histórias.</h1><p>Com seu livro, capuz e estrela, o mascote representa todos os mundos que encontram lugar no arquivo. O modelo 3D só carrega quando você escolher.</p><Link className="ghost-button" href="/">← Voltar ao Archive Nova</Link></div>
  <section className="nova-mascot-gallery" aria-label="Prévia do mascote">
   <div className="nova-mascot-stage" data-loaded={loaded} ref={stage}>
    {opened&&moduleReady&&visible&&!error?createElement('model-viewer',{ref:(node:Viewer|null)=>{viewer.current=node},src:MODEL,poster:POSTER,alt:'Mascote do Archive Nova em 3D. Use o toque, o mouse ou as setas para girar.','camera-controls':true,'touch-action':'pan-y','camera-orbit':'-20deg 75deg 10m','min-camera-orbit':'auto auto 5m','max-camera-orbit':'auto auto 15m','camera-target':'0.07m 1.80m 0m','field-of-view':'32deg',exposure:0.83,'interaction-prompt':'none','shadow-intensity':'0.35','environment-image':'neutral','animation-name':'Em pe','animation-crossfade-duration':100,loading:'eager',reveal:'auto','disable-pan':true,'aria-label':'Modelo 3D interativo do mascote'}):<img src={POSTER} width={512} height={512} alt="Mascote do Archive Nova, em pé com livro" decoding="async"/>}
   </div>
   {!opened?<button type="button" className="primary-button" onClick={()=>setOpened(true)}>Carregar modelo 3D</button>:<div className="nova-mascot-controls"><button type="button" className="secondary-button" onClick={close}>Voltar à imagem leve</button>{!loaded&&!error?<span role="status">Carregando modelo…</span>:null}</div>}
   {opened&&error?<p role="status">O visualizador 3D não está disponível neste dispositivo. A imagem permanece acessível.</p>:null}
   {loaded&&opened&&!error?<div className="nova-mascot-controls" aria-label="Animações do mascote">{Object.entries(CLIPS).map(([key,label])=><button key={key} type="button" className="secondary-button" aria-pressed={playing&&clip===key} disabled={!allowed} onClick={()=>play(key)}>{label}</button>)}<button type="button" className="ghost-button" disabled={!playing} onClick={()=>{viewer.current?.pause();setPlaying(false)}}>Pausar</button></div>:null}
   {loaded&&!allowed?<small>Movimento reduzido ou economia de dados estão ativos; você pode girar o modelo manualmente.</small>:null}
   <small>Imagem estática por padrão. O modelo e seu renderizador só são carregados por sua escolha; não há reprodução automática.</small>
  </section>
  <NovaMascotScenes/>
  <section className="nova-mascot-future"><h2>🧸 Nova Plushie</h2><p>Uma versão de pelúcia do nosso mascote está planejada para o futuro. Ainda não está disponível para compra.</p></section>
 </main>
}
