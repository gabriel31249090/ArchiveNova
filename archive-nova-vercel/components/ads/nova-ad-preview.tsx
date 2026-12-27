'use client'

import Link from 'next/link'
import { PARTNER_NOTICE_ROUTES, webLink, type PartnerNotice } from '@/lib/partner-notice'
import { useEffect, useId, useRef, useState } from 'react'
import { RootCommunityLink } from '@/components/shared/root-community-link'
import { readAppearance, subscribeAppearance } from '@/lib/nova-appearance'

const enabled = process.env.NEXT_PUBLIC_NOVA_AD_PREVIEW_ENABLED === 'true'
const mascotGallery = process.env.NEXT_PUBLIC_NOVA_MASCOT_PREVIEW === 'true'
const DISMISS_KEY = 'archive-nova:qa-plush-dismissed:v1'
// Public notice reads only the administrator-published snapshot.
export function NovaPartnerNotice({notice,art=null}: {notice:PartnerNotice;art?:{id:string;alt:string}|null}) {
  if(notice.destination==='external'){
    const url=webLink(notice.external_url)
    if(!url)return null
    return <a href={url} target="_blank" rel="noopener noreferrer" className="nova-partner-placement-preview nova-partner-notice-link" aria-label={'Learn more: '+url+' (opens in a new tab)'} lang="en">
      <span className="nova-partner-placement-label">✦ NOVA PARTNERS</span>
      <div>{art?<img className="nova-landing-notice-art" onError={e=>{e.currentTarget.hidden=true}} src={'/api/nova-landing-art/image?id='+encodeURIComponent(art.id)} alt={art.alt} loading="lazy" decoding="async" />:null}<h2>{notice.title}</h2><p>{notice.body}</p></div>
      <span className="nova-partner-placement-status"><strong className="nova-partner-cta">Learn more →</strong></span>
    </a>
  }
  return (
    <Link href={PARTNER_NOTICE_ROUTES[notice.destination]} prefetch={false} className="nova-partner-placement-preview nova-partner-notice-link" aria-label="Learn about the community partnership" lang="en">
      <span className="nova-partner-placement-label">✦ NOVA PARTNERS</span>
      <div>
        {art?<img className="nova-landing-notice-art" onError={e=>{e.currentTarget.hidden=true}} src={'/api/nova-landing-art/image?id='+encodeURIComponent(art.id)} alt={art.alt} loading="lazy" decoding="async" />:null}
        <h2>{notice.title}</h2>
        <p>{notice.body}</p>
      </div>
      <span className="nova-partner-placement-status"><strong className="nova-partner-cta">Learn more →</strong></span>
    </Link>
  )
}

type MotionConnection = EventTarget & { saveData?: boolean; effectiveType?: string }

function usePreviewMotion() {
  const [allowed, setAllowed] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const network = (navigator as Navigator & { connection?: MotionConnection }).connection
    const sync = () => {
      const prefs = readAppearance()
      setAllowed(!media.matches && !document.hidden && !network?.saveData && !['2g','slow-2g'].includes(network?.effectiveType || '') && prefs.effects === 'full' && prefs.palette !== 'contrast')
    }
    sync()
    const unsubscribe = subscribeAppearance(sync)
    media.addEventListener('change', sync)
    network?.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      unsubscribe()
      media.removeEventListener('change', sync)
      network?.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  return allowed
}

function PlushArt() {
  return <div className="nova-ad-preview-art" aria-hidden="true">
    <span className="nova-ad-preview-star first">✦</span><span className="nova-ad-preview-star second">✧</span>
    <img src="/nova-mascot/nova-plush-concept-preview.webp" alt="" width={480} height={480} loading="lazy" decoding="async" />
  </div>
}

function PlushLink() {
  return mascotGallery ? <Link href="/mascot" prefetch={false}>Conhecer o guardião →</Link> : null
}

// Nothing mounts or requests the teaser until an explicit button activation.
// Playback is a separate action using the browser's native controls.
function PlushTeaser() {
  const [open,setOpen]=useState(false)
  const trigger=useRef<HTMLButtonElement>(null)
  const dialog=useRef<HTMLDialogElement>(null)
  const closeButton=useRef<HTMLButtonElement>(null)
  const video=useRef<HTMLVideoElement>(null)
  const titleId=useId()
  const captionId=useId()

  useEffect(()=>{
    const node=dialog.current
    if(!open||!node)return
    if(!node.open)node.showModal()
    closeButton.current?.focus()
    return ()=>{if(node.open)node.close()}
  },[open])

  function close(){
    video.current?.pause()
    if(dialog.current?.open)dialog.current.close()
    setOpen(false)
    // Restore the exact opening control, including its belt position.
    requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}))
  }

  return <>
    <button ref={trigger} className="nova-plush-teaser-trigger" type="button" aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}>▶ Ver teaser</button>
    {open?<dialog ref={dialog} className="nova-plush-teaser-dialog" aria-labelledby={titleId} aria-describedby={captionId}
      onCancel={event=>{event.preventDefault();close()}}>
      <header>
        <div><p className="nova-ad-preview-kicker">Prévia QA · Projeto futuro</p><h2 id={titleId}>Nova em pelúcia</h2></div>
        <button ref={closeButton} className="nova-plush-teaser-close" type="button" aria-label="Fechar teaser" onClick={close}>×</button>
      </header>
      <figure>
        <video ref={video} controls muted playsInline preload="metadata" poster="/nova-mascot/nova-plush-concept-preview.webp"
          aria-label="Teaser visual, sem áudio, de Nova em pelúcia" src="/nova-mascot/nova-plush-teaser.mp4"/>
        <figcaption id={captionId}>Apresentação visual, sem áudio, do conceito de pelúcia do guardião do Archive Nova. É um projeto futuro, ainda não disponível para venda.</figcaption>
      </figure>
    </dialog>:null}
  </>
}

// This is an internal editorial announcement, not a product listing. No pricing,
// tracking, interest form, external creative or checkout.
function PlushNotice({ location }: { location: 'landing' | 'home' }) {
  const [dismissed, setDismissed] = useState(false)
  const allowed = usePreviewMotion()
  const noticeRef = useRef<HTMLElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const node=noticeRef.current
    if(!node||!('IntersectionObserver' in window))return
    const observer=new IntersectionObserver(entries=>setVisible(entries.some(e=>e.isIntersecting)),{threshold:.12})
    observer.observe(node)
    return ()=>observer.disconnect()
  },[dismissed])
  useEffect(() => {
    try { setDismissed(sessionStorage.getItem(DISMISS_KEY) === '1') } catch {}
  }, [])
  function dismiss() {
    setDismissed(true)
    try { sessionStorage.setItem(DISMISS_KEY, '1') } catch {}
  }
  if (dismissed) return null
  return <aside ref={noticeRef} className={'nova-ad-preview-notice '+location} data-motion={allowed?'full':'off'} data-visible={visible} aria-label="Prévia do anúncio da futura pelúcia">
    <div className="nova-ad-preview-notice-header"><span>✧ Prévia QA · Comunicado</span><button type="button" onClick={dismiss} aria-label="Dispensar anúncio da pelúcia">×</button></div>
    <PlushArt />
    <div className="nova-ad-preview-notice-copy">
      <p className="nova-ad-preview-kicker">Um guardião para sua estante</p>
      <h3>Nova em pelúcia</h3>
      <p>Conceito de um projeto futuro. Ainda não está disponível para venda.</p>
      <div className="nova-plush-teaser-actions"><PlushLink /><PlushTeaser /></div>
    </div>
  </aside>
}

function PreviewStrip() {
  const strip = useRef<HTMLDivElement>(null)
  const direction = useRef(1)
  const allowed = usePreviewMotion()
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [visible, setVisible] = useState(false)
  const [mode, setMode] = useState<'strip'|'slider'>('strip')
  const [index, setIndex] = useState(0)
  const running = allowed && !paused && !hovered && !focused && visible

  useEffect(() => {
    const node = strip.current
    if (!node || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(entries => setVisible(entries.some(e => e.isIntersecting)), { threshold: 0.1 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  // Scroll a single real list, no duplicated or inaccessible cloned links.
  // At an endpoint the belt reverses naturally instead of jumping.
  useEffect(() => {
    const node = strip.current
    if (!node || !running || mode !== 'strip') return
    let frame = 0, last = 0, fractional = 0
    function step(now: number) {
      if (!node) return
      if (last) {
        const delta = Math.min(now - last, 50)
        const end = node.scrollWidth - node.clientWidth
        if (end>1) {
          if (node.scrollLeft >= end-1) direction.current=-1
          if (node.scrollLeft <= 1) direction.current=1
          fractional += delta * 0.024 * direction.current
          if (Math.abs(fractional)>=1) {
            const move = Math.trunc(fractional)
            node.scrollLeft += move
            fractional -= move
          }
        }
      }
      last=now
      frame=requestAnimationFrame(step)
    }
    frame=requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [running,mode])

  useEffect(() => {
    if (!running || mode !== 'slider') return
    const timer = window.setInterval(() => go(index===2?0:index+1,false),6500)
    return () => clearInterval(timer)
  }, [running,mode,index])

  function go(next:number, user=true) {
    const node=strip.current
    if (!node) return
    const target=Math.max(0,Math.min(2,next))
    const card=node.children.item(target) as HTMLElement | null
    if (card) node.scrollTo({left: card.offsetLeft,behavior:allowed?'smooth':'instant'})
    setIndex(target)
    if (user) setPaused(true)
  }
  function move(step:number) {
    const node=strip.current
    if (!node) return
    if(mode==='slider')go((index+step+3)%3)
    else {
      const cards=Array.from(node.children) as HTMLElement[]
      const nearest=cards.reduce((best,card,i)=>Math.abs(card.offsetLeft-node.scrollLeft)<Math.abs(cards[best].offsetLeft-node.scrollLeft)?i:best,0)
      go(nearest+step)
    }
  }

  return <section className="nova-ad-preview-strip" aria-labelledby="nova-ad-preview-title" data-motion={allowed?'full':'off'}
    onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)}
    onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false)}}>
    <div className="nova-ad-preview-toolbar">
      <div><span className="nova-ad-preview-kicker">Prévia QA · Sem publicidade externa</span><h2 id="nova-ad-preview-title">Descubra o que vem no arquivo</h2></div>
      <div role="group" aria-label="Controles dos banners" className="nova-ad-preview-controls">
        <button type="button" onClick={()=>move(-1)} aria-label="Banner anterior">←</button>
        <button type="button" onClick={()=>move(1)} aria-label="Próximo banner">→</button>
        <button type="button" aria-pressed={paused||!allowed} onClick={()=>setPaused(v=>!v)} disabled={!allowed} aria-label={paused||!allowed?'Reproduzir banners':'Pausar banners'}>{paused||!allowed?'▶':'Ⅱ'}</button>
        <button type="button" className="nova-ad-preview-mode" aria-pressed={mode==='slider'} onClick={()=>{setMode(v=>v==='strip'?'slider':'strip');go(0,false)}}>{mode==='strip'?'Modo: esteira':'Modo: slides'}</button>
      </div>
    </div>
    <div ref={strip} className={'nova-ad-preview-belt '+mode} tabIndex={0} aria-label="Banners. Use as setas ou deslize horizontalmente."
      onScroll={e=>{if(mode==='slider'){const node=e.currentTarget;const cards=Array.from(node.children) as HTMLElement[];const nearest=cards.reduce((best,card,i)=>Math.abs(card.offsetLeft-node.scrollLeft)<Math.abs(cards[best].offsetLeft-node.scrollLeft)?i:best,0);setIndex(nearest)}}}
      onPointerDown={()=>setPaused(true)}
      onKeyDown={e=>{if(e.target!==e.currentTarget)return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}}}>
      <article className="nova-ad-preview-banner root"><div className="nova-ad-preview-symbol" aria-hidden="true">✧</div><div><span>Comunidade oficial</span><h3>Histórias se encontram.</h3><p>Converse com leitores e autores no nosso servidor do Root.</p><RootCommunityLink compact /></div></article>
      <article className="nova-ad-preview-banner writer"><div className="nova-ad-preview-symbol" aria-hidden="true">✎</div><div><span>Writer Cloud</span><h3>Seu próximo capítulo.</h3><p>Crie e organize suas histórias. Escrever continua grátis.</p><Link href="/write" prefetch={false}>Abrir Writer →</Link></div></article>
      <article className="nova-ad-preview-banner plush"><PlushArt/><div><span>Projeto futuro · conceitual</span><h3>Nova em pelúcia</h3><p>Um pequeno guardião para sua estante. Não disponível para venda.</p><div className="nova-plush-teaser-actions"><PlushLink/><PlushTeaser/></div></div></article>
    </div>
    {mode==='slider'?<div className="nova-ad-preview-dots" role="group" aria-label="Selecionar banner">{['Comunidade','Writer','Pelúcia'].map((name,i)=><button type="button" key={name} aria-label={'Mostrar '+name} aria-pressed={index===i} onClick={()=>go(i)}>{i+1}</button>)}</div>:null}
  </section>
}

export function NovaAdPreviewLanding() {
  if (!enabled) return null
  return <div className="nova-ad-preview-zone"><PreviewStrip/><PlushNotice location="landing"/></div>
}

export function NovaAdPreviewHome() {
  if (!enabled) return null
  return <PlushNotice location="home"/>
}
