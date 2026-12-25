'use client'

import {useEffect, useId, useRef, useState} from 'react'
import {readAppearance, subscribeAppearance} from '@/lib/nova-appearance'
import {
  encodeMascotSticker, MASCOT_STICKERS, MASCOT_STICKERS_ENABLED, MASCOT_STICKER_DURATION_MS,
  mascotStickerImage, parseMascotSticker, type MascotSticker,
  type MascotStickerId, type MascotStickerMode,
} from '@/lib/nova-mascot-stickers'

/** Separate from the text form so sending a sticker never clears a text draft. */
export function MascotStickerPicker({disabled, send}: {disabled: boolean; send: (body: string) => Promise<boolean>}) {
  const [expanded, setExpanded] = useState(false)
  const [selected, setSelected] = useState<MascotStickerId>('happy')
  const [mode, setMode] = useState<MascotStickerMode>('still')
  const toggle = useRef<HTMLButtonElement>(null)
  const focusReturn = useRef(false)
  const panel = useId()
  useEffect(() => {
    if (!expanded && !disabled && focusReturn.current) {
      focusReturn.current = false
      toggle.current?.focus()
    }
  }, [expanded, disabled])

  if (!MASCOT_STICKERS_ENABLED) return null

  async function submit() {
    const body = encodeMascotSticker(selected, mode)
    if (disabled || !body) return
    if (await send(body)) {
      focusReturn.current = true
      setExpanded(false)
    }
  }

  return <section className="nova-post-stickers" aria-label="Figurinhas do mascote">
    <button className="nova-sticker-toggle" type="button" ref={toggle}
      aria-expanded={expanded} aria-controls={expanded ? panel : undefined}
      disabled={disabled}
      onClick={() => setExpanded(open => !open)}>
      <img src={mascotStickerImage('happy')!} width={28} height={28} alt="" decoding="async" />
      Figurinhas Nova
      <span aria-hidden="true">{expanded ? '−' : '+'}</span>
    </button>
    {expanded ? <div id={panel} className="nova-sticker-picker">
      <div className="nova-sticker-picker-header">
        <strong>Escolha uma expressão</strong>
        <span>Uma reação por comentário.</span>
      </div>
      <div className="nova-sticker-grid" role="group" aria-label="Expressões">
        {MASCOT_STICKERS.map(item => <button type="button" key={item.id}
          aria-pressed={selected === item.id} disabled={disabled}
          onClick={() => setSelected(item.id)}>
          <img src={mascotStickerImage(item.id)!} width={72} height={72} alt="" loading="lazy" decoding="async" />
          <span>{item.label}</span>
        </button>)}
      </div>
      <div className="nova-sticker-mode" role="group" aria-label="Tipo de figurinha">
        <button type="button" aria-pressed={mode === 'still'} disabled={disabled} onClick={() => setMode('still')}>Estática</button>
        <button type="button" aria-pressed={mode === 'animated'} disabled={disabled} onClick={() => setMode('animated')}>Animada</button>
      </div>
      <p>As animações só são reproduzidas quando o leitor quiser.</p>
      <button type="button" className="nova-sticker-send primary-button" disabled={disabled} onClick={() => void submit()}>
        {disabled ? 'Enviando…' : 'Comentar figurinha'}
      </button>
    </div> : null}
  </section>
}

type SaveDataConnection = EventTarget & {saveData?: boolean}

/** Explicit playback, gated by visibility and the reader's preferences. */
function AnimatedMascotSticker({sticker}: {sticker: MascotSticker}) {
  const area = useRef<HTMLElement>(null)
  const [available, setAvailable] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!area.current || !('IntersectionObserver' in window)) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const network = (navigator as Navigator & {connection?: SaveDataConnection}).connection
    let visible = false
    function refresh() {
      const appearance = readAppearance()
      const allowed = visible && !document.hidden && !motion.matches && !network?.saveData &&
        appearance.effects === 'full' && appearance.palette !== 'contrast'
      setAvailable(allowed)
      if (!allowed) {setPlaying(false); setLoaded(false)}
    }
    const observer = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .5)
      refresh()
    }, {threshold: [0, .5]})
    observer.observe(area.current)
    const unsubscribe = subscribeAppearance(refresh)
    motion.addEventListener('change', refresh)
    network?.addEventListener('change', refresh)
    document.addEventListener('visibilitychange', refresh)
    refresh()
    return () => {
      observer.disconnect()
      unsubscribe()
      motion.removeEventListener('change', refresh)
      network?.removeEventListener('change', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const active = playing && available && !failed
  // The rendered sticker clips last one second and play once. Restore the
  // poster after that so readers can explicitly replay, never loop forever.
  useEffect(() => {
    if (!active || !loaded) return
    const stop = window.setTimeout(() => {setPlaying(false); setLoaded(false)}, MASCOT_STICKER_DURATION_MS+150)
    return () => window.clearTimeout(stop)
  }, [active, loaded])
  return <figure ref={area} className="nova-comment-sticker">
    <img src={mascotStickerImage(sticker.id, active)!}
      width={160} height={160} loading="lazy" decoding="async"
      alt={'Mascote Nova: ' + sticker.label} data-playing={active ? 'true' : 'false'}
      onLoad={() => {if (active) setLoaded(true)}}
      onError={() => {if (active) {setPlaying(false); setLoaded(false); setFailed(true)}}} />
    <button type="button" disabled={!available || failed} aria-pressed={active}
      onClick={() => {setLoaded(false); setPlaying(value => available && !failed && !value)}}>
      {active ? 'Parar animação' : failed ? 'Animação indisponível' : 'Reproduzir animação'}
    </button>
  </figure>
}

/** Use React text rendering for every non-sticker comment. No HTML/URL parser. */
export function MascotCommentBody({body}: {body: string}) {
  const sticker = parseMascotSticker(body)
  if (!sticker) return <p>{body}</p>
  if (!MASCOT_STICKERS_ENABLED) return <p>Figurinha Nova: {sticker.label}{sticker.mode === 'animated' ? ' (animada)' : ''}.</p>
  if (sticker.mode === 'animated') return <AnimatedMascotSticker key={body} sticker={sticker}/>
  return <figure className="nova-comment-sticker"><img src={mascotStickerImage(sticker.id)!}
    width={160} height={160} alt={'Mascote Nova: ' + sticker.label} loading="lazy" decoding="async" /></figure>
}
