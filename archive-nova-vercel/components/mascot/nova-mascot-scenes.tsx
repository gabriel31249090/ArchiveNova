'use client'
import {useEffect,useRef,useState} from 'react'
import {readAppearance,subscribeAppearance} from '@/lib/nova-appearance'
import {MASCOT_STICKERS,MASCOT_STICKER_DURATION_MS} from '@/lib/nova-mascot-stickers'
import {MASCOT_BODY_DURATION_MS} from '@/lib/nova-surprises'
const SCENES=[
 {id:'idle-free',label:'Descanso',description:'Sem livro na mão, observando o espaço.'},
 {id:'retrieve',label:'Pega o livro',description:'Tira o livro de junto do manto e segura pela capa.'},
 {id:'read-context',label:'Leitura',description:'O conteúdo fica voltado para ele enquanto lê.'},
 {id:'writing-note',label:'Escrevendo',description:'Uma ideia ganha forma: segura a prancheta e escreve com a caneta.'},
 {id:'paper-note',label:'Consulta',description:'Levanta a prancheta e confere as anotações antes de ajudar.'},
 {id:'run-circle',label:'Corridinha',description:'Dá uma volta animada sem carregar nenhum livro.'},
 {id:'sit-perch',label:'Sentadinho',description:'Descansa no topo de uma letra ou na borda de um cartão.'},
 {id:'walk',label:'Passeio',description:'Caminha na margem livre quando o leitor permitir.'},
 {id:'wave',label:'Aceno livre',description:'Cumprimenta sem carregar o livro.'},
 {id:'jump',label:'Pulo livre',description:'Comemora com a cauda acompanhando o movimento.'},
 {id:'bow',label:'Boas-vindas',description:'Uma reverência para quem chega à landing.'},
 {id:'delight',label:'Animado',description:'Um pequeno pulo ao encontrar você na página inicial.'},
 {id:'sleepy',label:'Sonolento',description:'Cochilando sem livro, com as mãos no colo da biblioteca.'},
 {id:'recommend',label:'Indicação',description:'Erguendo o livro nas estantes dos autores.'},
 {id:'lost',label:'Perdido',description:'Procurando o caminho quando o link não existe.'},
] as const
const ITEMS=[...SCENES.map(s=>({...s,kind:'visit' as const,duration:MASCOT_BODY_DURATION_MS})),...MASCOT_STICKERS.map(s=>({...s,description:'Expressão da estrela facial para comentários.',kind:'sticker' as const,duration:MASCOT_STICKER_DURATION_MS}))]
export function NovaMascotScenes(){
 const [selected,setSelected]=useState('idle-free'),[allowed,setAllowed]=useState(false),[playing,setPlaying]=useState(false),[loaded,setLoaded]=useState(false),[failed,setFailed]=useState(false)
 const area=useRef<HTMLDivElement>(null)
 const item=ITEMS.find(i=>i.id===selected)||ITEMS[0],base='/nova-mascot/'+item.kind+'-'+item.id
 useEffect(()=>{
  const element=area.current
  if(!element||!('IntersectionObserver' in window))return
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
  const network=(navigator as Navigator&{connection?:EventTarget&{saveData?:boolean}}).connection
  let visible=false
  const refresh=()=>{
   const appearance=readAppearance()
   const canPlay=visible&&!document.hidden&&!motion.matches&&!network?.saveData&&appearance.effects==='full'&&appearance.palette!=='contrast'
   setAllowed(canPlay)
   if(!canPlay){setPlaying(false);setLoaded(false)}
  }
  const io=new IntersectionObserver(entries=>{visible=entries.some(e=>e.isIntersecting&&e.intersectionRatio>=.5);refresh()},{threshold:[0,.5]})
  io.observe(element);const unsub=subscribeAppearance(refresh);motion.addEventListener('change',refresh);network?.addEventListener('change',refresh);document.addEventListener('visibilitychange',refresh);refresh()
  return()=>{io.disconnect();unsub();motion.removeEventListener('change',refresh);network?.removeEventListener('change',refresh);document.removeEventListener('visibilitychange',refresh)}
 },[])
 useEffect(()=>{
  if(!playing||!loaded)return
  const timer=window.setTimeout(()=>{setPlaying(false);setLoaded(false)},item.duration+150)
  return()=>window.clearTimeout(timer)
 },[playing,loaded,item.duration])
 const active=playing&&allowed&&!failed
 return <section className="nova-mascot-scenes" aria-label="Cenas e expressões">
  <div><p className="eyebrow">Expressões · Nova</p><h2>Um mascote, muitas histórias.</h2><p>Escolha uma cena ou expressão. As imagens são leves e a animação só começa quando você pedir.</p></div>
  <div className="nova-mascot-scenes-layout">
   <div className="nova-mascot-scene-choices" role="group" aria-label="Escolher cena ou expressão">
    {ITEMS.map(choice=><button type="button" key={choice.id} aria-pressed={choice.id===selected} onClick={()=>{setPlaying(false);setLoaded(false);setFailed(false);setSelected(choice.id)}}><img src={'/nova-mascot/'+choice.kind+'-'+choice.id+'-poster.webp'} width={72} height={72} alt="" loading="lazy" decoding="async"/><span>{choice.label}</span></button>)}
   </div>
   <div ref={area} className="nova-mascot-scene-preview">
    <img src={base+(active?'.webp':'-poster.webp')} alt={item.label+' – mascote Nova'} width={224} height={224} onLoad={()=>{if(active)setLoaded(true)}} onError={()=>{if(active){setPlaying(false);setLoaded(false);setFailed(true)}}} decoding="async"/>
    <strong>{item.label}</strong><p>{item.description}</p>
    <button className="secondary-button" type="button" disabled={!allowed||failed} aria-pressed={active} onClick={()=>{setLoaded(false);setPlaying(!active)}}>{active?'Parar':failed?'Animação indisponível':'Reproduzir animação'}</button>
   </div>
  </div>
 </section>
}
