'use client'
import Link from 'next/link'
import {useEffect,useState} from 'react'
import { NOVA_SURPRISES_ENABLED } from '@/lib/nova-surprises'
import { WallpaperSettings } from '@/components/shared/wallpaper-settings'
import { AppearanceCopySettings } from '@/components/shared/appearance-copy-settings'
import { APPEARANCE_COPY_ENABLED } from '@/lib/nova-appearance-copy'
import {DEFAULT_APPEARANCE,readAppearance,readThemeMode,resolvedTheme,saveAppearance,subscribeAppearance,type Appearance,type ThemeMode,type Palette,type Background,type Effects,type Frame} from '@/lib/nova-appearance'
const palettes:{id:Palette;name:string;description:string;colors:string[]}[]=[
 {id:'classic',name:'Nova Clássico',description:'O rosa e o papel que você já conhece.',colors:['#f5f3ef','#8d1d35','#201b1c']},
 {id:'astral',name:'Biblioteca Astral',description:'Tons de noite, violeta e profundidade.',colors:['#1b2032','#c4b1ff','#f6f4ff']},
 {id:'paper',name:'Papel & Âmbar',description:'Luz quente, tinta e textura de livro.',colors:['#f0e6d6','#79501e','#382c21']},
 {id:'aurora',name:'Aurora',description:'Verde-azulado, calmo e luminoso.',colors:['#192b27','#86e2c7','#eafaf2']},
 {id:'contrast',name:'Alto contraste',description:'Separação forte entre texto e superfície.',colors:['#000000','#ffeb7a','#ffffff']},
 {id:'ocean',name:'Mar Profundo',description:'Azul marinho e luz de água.',colors:['#102637','#77c8f4','#e8f6ff']},
 {id:'sakura',name:'Sakura',description:'Rosa suave e ameixa, como papel tingido.',colors:['#392435','#ffb4d2','#fff0f7']},
 {id:'noir',name:'Noir Editorial',description:'Grafite, prata e detalhes dourados.',colors:['#22252a','#e5c481','#f0f1f2']}
]
const backgrounds:{id:Background;name:string;detail:string}[]=[
 {id:'default',name:'Original',detail:'O fundo suave do Archive Nova.'},{id:'stars',name:'Constelações',detail:'Estrelas discretas, desenhadas em CSS.'},{id:'paper',name:'Textura de papel',detail:'Pontilhado sutil, sem download.'},{id:'plain',name:'Liso',detail:'Sem textura nem decoração de fundo.'}
]
const frames:{id:Frame;name:string;detail:string}[]=[
 {id:'archive',name:'Archive original',detail:'Bordas suaves e acabamento editorial padrão.'},
 {id:'medieval',name:'Medieval',detail:'Metal trabalhado, madeira e rebites discretos.'},
 {id:'victorian',name:'Vitoriano',detail:'Contorno duplo, dourado envelhecido e cantos ornamentais.'},
 {id:'cozy',name:'Cozy',detail:'Papel, costura delicada e formas aconchegantes.'},
 {id:'lofi',name:'Lo-fi',detail:'Traços gráficos e volume de botões retrô.'},
 {id:'beach',name:'Praia',detail:'Bordas arredondadas, mar e areia.'}
]
const recommendedPalette:Record<Frame,Palette>={archive:'classic',medieval:'paper',victorian:'noir',cozy:'sakura',lofi:'astral',beach:'ocean'}
const effects:{id:Effects;name:string;detail:string}[]=[
 {id:'full',name:'Normais',detail:'Animações suaves quando o dispositivo permitir.'},{id:'reduced',name:'Reduzidos',detail:'Menos movimento e transições.'},{id:'off',name:'Desligados',detail:'Sem efeitos decorativos animados.'}
]
export function NovaAppearanceSettings(){
 const [pref,setPref]=useState<Appearance>(DEFAULT_APPEARANCE),[mode,setMode]=useState<ThemeMode>('light'),[status,setStatus]=useState(''),[actual,setActual]=useState<'light'|'dark'>('light')
 useEffect(()=>{const sync=()=>{setPref(readAppearance());const theme=readThemeMode();setMode(theme);setActual(resolvedTheme(theme))};sync();return subscribeAppearance(sync)},[])
 function choose(next:Appearance,nextMode=mode){setPref(next);setMode(nextMode);setActual(resolvedTheme(nextMode));setStatus(saveAppearance(next,nextMode)?'Preferências salvas neste navegador.':'Preferências aplicadas nesta aba; o navegador bloqueou o armazenamento.')}
 return <>
  <header className="nova-appearance-header"><Link href="/" aria-label="Archive Nova início"><span aria-hidden="true">✦</span><strong>Archive Nova</strong></Link><Link className="secondary-button" href="/explore">Voltar ao arquivo</Link></header>
  <main className="nova-appearance-page" id="main">
   <section className="nova-appearance-hero"><div><p className="eyebrow">NOVA EXPERIENCE</p><h1>O arquivo do seu jeito.</h1><p>Escolha cores, molduras, fundo e movimento. A aparência muda na hora, sem alterar suas obras, seu perfil ou o tema do papel de leitura.</p></div><div className="nova-appearance-preview" aria-label="Prévia da aparência"><span>PRÉVIA AO VIVO</span><h2>Histórias merecem um lugar.</h2><p>Um espaço para ler e escrever no seu ritmo.</p><span className="nova-appearance-preview-button">✦ Explorar</span></div></section>
   <div className="nova-appearance-content">
    <section className="nova-appearance-panel"><h2>Modo de cor</h2><p>O modo atual é {actual==='dark'?'escuro':'claro'}.</p><div className="nova-appearance-choice" role="group" aria-label="Modo de cor">{(['light','dark','system'] as const).map(v=><button key={v} type="button" aria-pressed={mode===v} onClick={()=>choose(pref,v)}>{v==='light'?'Claro':v==='dark'?'Escuro':'Sistema'}</button>)}</div></section>
    <section className="nova-appearance-panel"><h2>Paleta do arquivo</h2><p>As paletas têm versões clara e escura.</p><div className="nova-palette-grid" role="group" aria-label="Paletas de cor">{palettes.map(item=><button key={item.id} type="button" className="nova-palette-card" aria-pressed={pref.palette===item.id} onClick={()=>choose({...pref,palette:item.id})}><div className="nova-palette-swatches" aria-hidden="true">{item.colors.map(color=><i key={color} style={{background:color}}/>)}</div><strong>{item.name}</strong><small>{item.description}</small>{pref.palette===item.id?<span className="nova-preference-chosen">Selecionado</span>:null}</button>)}</div></section>
    <section className="nova-appearance-panel nova-frame-panel"><h2>Molduras e botões</h2><p>As prévias mostram combinações sugeridas de cores e molduras. Escolha só a moldura ou aplique também a paleta abaixo. Archive original é o padrão.</p><div className="nova-frame-grid" role="group" aria-label="Estilos de moldura">{frames.map(item=><button key={item.id} type="button" className="nova-frame-card" aria-pressed={pref.frame===item.id} onClick={()=>choose({...pref,frame:item.id})}><span className="nova-frame-sample" data-frame-sample={item.id} aria-hidden="true"><span>✦ Explorar</span></span><strong>{item.name}</strong><small>{item.detail}</small>{pref.frame===item.id?<span className="nova-preference-chosen">Selecionado</span>:null}</button>)}</div><div className="nova-frame-combination"><div><strong>Combinação sugerida</strong><p>{frames.find(f=>f.id===pref.frame)?.name} + {palettes.find(p=>p.id===recommendedPalette[pref.frame])?.name}. Altera só a paleta, sem mexer no fundo.</p></div><button type="button" className="secondary-button" onClick={()=>choose({...pref,palette:recommendedPalette[pref.frame]})}>Usar paleta sugerida</button></div></section>
    <section className="nova-appearance-panel"><h2>Fundo</h2><div className="nova-appearance-option-list" role="group" aria-label="Fundo do site">{backgrounds.map(v=><button key={v.id} type="button" aria-pressed={pref.background===v.id} onClick={()=>choose({...pref,background:v.id})}><b>{v.name}</b><small>{v.detail}</small></button>)}</div></section>
    <section className="nova-appearance-panel"><h2>Movimento e efeitos</h2><p>O modo de movimento reduzido do seu sistema sempre é respeitado.</p><div className="nova-appearance-option-list" role="group" aria-label="Efeitos visuais">{effects.map(v=><button key={v.id} type="button" aria-pressed={pref.effects===v.id} onClick={()=>choose({...pref,effects:v.id})}><b>{v.name}</b><small>{v.detail}</small></button>)}</div>{NOVA_SURPRISES_ENABLED?<div className="nova-surprise-setting"><label><input type="checkbox" checked={pref.surprises} onChange={event=>choose({...pref,surprises:event.target.checked})}/><span><strong>Pequenas surpresas</strong><small>Eventos raros e silenciosos, na entrada, no início, em perfis de autor e nas estantes. Nunca aparecem durante leitura ou escrita. Efeitos reduzidos ou desligados sempre têm prioridade.</small></span></label></div>:null}</section>
   </div>
   <WallpaperSettings selected={pref.background==='custom'} onSelect={()=>choose({...readAppearance(),background:'custom'},readThemeMode())} onRemove={()=>{const current=readAppearance();if(current.background==='custom')choose({...current,background:'default'},readThemeMode())}}/>
   {APPEARANCE_COPY_ENABLED?<AppearanceCopySettings/>:null}
   <section className="nova-appearance-reset"><div><h2>Seu padrão, a qualquer momento</h2><p>Essas escolhas ficam neste navegador, personalizações de uma conta ficam separadas das demais. A conta recém-criada começa com Archive original. {APPEARANCE_COPY_ENABLED?'Só são enviadas à conta se você escolher salvar uma cópia; a mídia permanece local.':'Não são enviadas ao servidor; o papel de parede é local ao dispositivo.'}</p><p role="status" aria-live="polite">{status}</p></div><button className="secondary-button" type="button" onClick={()=>choose(DEFAULT_APPEARANCE,'light')}>Restaurar padrão</button></section>
  </main>
 </>
}
