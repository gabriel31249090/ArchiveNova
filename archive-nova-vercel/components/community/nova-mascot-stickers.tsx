'use client'

import {Fragment, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent} from 'react'
import {readAppearance, subscribeAppearance} from '@/lib/nova-appearance'
import {
  encodeMascotSticker, MASCOT_STICKERS, MASCOT_BODY_STICKERS, MASCOT_STICKERS_ENABLED, mascotStickerDuration,
  mascotStickerImage, parseMascotSticker, type MascotSticker,
  type MascotStickerId, type MascotStickerMode,
} from '@/lib/nova-mascot-stickers'
import {
 COMMENT_EMOJI_CATEGORIES, COMMENT_LENGTH_LIMIT, findCommentEmojis, insertCommentEmoji, splitCommentEmojis,
 type CommentEmoji, type CommentEmojiCategory,
} from '@/lib/nova-comment-emojis'

/** The same plain-text comment form accepts normal Unicode and Nova shortcodes. */
export function CommunityCommentComposer({authenticated,disabled,sendText,sendSticker}: {
  authenticated:boolean
  disabled:boolean
  sendText:(body:string,onSuccess:()=>void)=>Promise<boolean>
  sendSticker:(body:string)=>Promise<boolean>
}) {
  const [draft,setDraft]=useState('')
  const [notice,setNotice]=useState('')
  const input=useRef<HTMLInputElement>(null)
  const preview=MASCOT_STICKERS_ENABLED&&splitCommentEmojis(draft).some(part=>part.kind==='nova')
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const body=draft.trim()
    if(!authenticated||disabled||!body)return
    await sendText(body,()=>{setDraft('');setNotice('')})
  }
  function insert(item:CommentEmoji){
    if(!authenticated||disabled||!input.current||(item.kind==='nova'&&!MASCOT_STICKERS_ENABLED))return false
    const element=input.current
    const result=insertCommentEmoji(element.value,element.selectionStart??element.value.length,element.selectionEnd??element.value.length,item)
    if(!result){setNotice('Limite de texto ou de emojis Nova atingido (até 20 por comentário).');return false}
    setDraft(result.value)
    setNotice(item.label+' adicionado ao comentário.')
    // A picker button takes focus, but the input retains its selection. Wait
    // until React commits the new value before moving the caret back to it.
    requestAnimationFrame(()=>{
      if(input.current!==element||!element.isConnected||element.disabled)return
      element.focus({preventScroll:true})
      element.setSelectionRange(result.caret,result.caret)
    })
    return true
  }
  return <>
    <form onSubmit={event=>void submit(event)}>
      <input ref={input} name="comment" aria-label="Comentário da publicação" maxLength={COMMENT_LENGTH_LIMIT}
        placeholder={authenticated?'Adicionar comentário…':'Entre para comentar'}
        value={draft} onChange={event=>{setDraft(event.target.value);setNotice('')}} disabled={!authenticated||disabled}/>
      <button disabled={!authenticated||disabled}>Enviar</button>
    </form>
    {preview?<section className="nova-emoji-preview" aria-label="Prévia do comentário"><small>Prévia</small><p><InlineCommentText body={draft}/></p></section>:null}
    {notice?<p className="nova-emoji-notice" role="status">{notice}</p>:null}
    {authenticated?<MascotStickerPicker disabled={disabled} send={sendSticker} insert={insert}/>:null}
  </>
}

function focusEmojiGrid(event:KeyboardEvent<HTMLDivElement>){
  const keys=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End']
  if(!keys.includes(event.key)||!(event.target instanceof HTMLButtonElement))return
  const buttons=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
  const index=buttons.indexOf(event.target)
  if(index===-1||!buttons.length)return
  const columns=getComputedStyle(event.currentTarget).gridTemplateColumns.split(' ').length
  const step=event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:event.key==='ArrowUp'?-columns:columns
  const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:Math.min(buttons.length-1,Math.max(0,index+step))
  event.preventDefault()
  buttons[next]?.focus()
}

/** Separate sticker send keeps a draft intact. Inline emoji use the text input. */
export function MascotStickerPicker({disabled, send, insert}: {disabled: boolean; send: (body: string) => Promise<boolean>;insert:(item:CommentEmoji)=>boolean}) {
  const [panelMode,setPanelMode] = useState<'stickers'|'emojis'|null>(null)
  const [selected, setSelected] = useState<MascotStickerId>('happy')
  const [mode, setMode] = useState<MascotStickerMode>('still')
  const [stickerGroup,setStickerGroup]=useState<'heads'|'body'>('heads')
  const [category,setCategory]=useState<CommentEmojiCategory>(MASCOT_STICKERS_ENABLED?'nova':'faces')
  const [query,setQuery]=useState('')
  const toggle = useRef<HTMLButtonElement>(null)
  const emojiToggle=useRef<HTMLButtonElement>(null)
  const focusReturn = useRef(false)
  const panel = useId()
  const emojiItems=findCommentEmojis(category,query,MASCOT_STICKERS_ENABLED)
  useEffect(() => {
    if (!panelMode && !disabled && focusReturn.current) {
      focusReturn.current = false
      toggle.current?.focus()
    }
  }, [panelMode, disabled])

  async function submit() {
    const body = encodeMascotSticker(selected, mode)
    if (disabled || !body) return
    if (await send(body)) {
      focusReturn.current = true
      setPanelMode(null)
    }
  }
  function togglePanel(next:'emojis'|'stickers'){
    setPanelMode(current=>current===next?null:next)
    setQuery('')
  }
  return <section className="nova-post-stickers" aria-label="Emojis e figurinhas dos comentários" onKeyDown={event=>{
    if(event.key!=='Escape'||!panelMode)return
    event.preventDefault()
    const trigger=panelMode==='emojis'?emojiToggle.current:toggle.current
    setPanelMode(null)
    trigger?.focus()
  }}>
    <div className="nova-sticker-toolbar">
      <button className="nova-sticker-toggle" type="button" ref={emojiToggle}
        aria-expanded={panelMode==='emojis'} aria-controls={panelMode==='emojis'?panel:undefined}
        disabled={disabled} onClick={()=>togglePanel('emojis')}>
        <span aria-hidden="true">😊</span> Emojis <span aria-hidden="true">{panelMode==='emojis'?'−':'+'}</span>
      </button>
      {MASCOT_STICKERS_ENABLED?<button className="nova-sticker-toggle" type="button" ref={toggle}
        aria-expanded={panelMode==='stickers'} aria-controls={panelMode==='stickers'?panel:undefined}
        disabled={disabled} onClick={()=>togglePanel('stickers')}>
        <img src={mascotStickerImage('happy')!} width={28} height={28} alt="" decoding="async" />
        Figurinhas Nova <span aria-hidden="true">{panelMode==='stickers'?'−':'+'}</span>
      </button>:null}
    </div>
    {panelMode==='emojis'?<div id={panel} className="nova-sticker-picker nova-emoji-picker">
      <div className="nova-sticker-picker-header"><strong>Emojis do comentário</strong><span>Escolha um emoji para inserir junto do texto.</span></div>
      <input type="search" aria-label="Pesquisar emojis" placeholder="Pesquisar: feliz, livro, coração…" value={query}
        maxLength={80} disabled={disabled} onChange={event=>setQuery(event.target.value)}/>
      <div className="nova-sticker-mode nova-emoji-categories" role="group" aria-label="Categorias de emojis">
        {COMMENT_EMOJI_CATEGORIES.filter(item=>MASCOT_STICKERS_ENABLED||item.id!=='nova').map(item=>
          <button type="button" key={item.id} aria-pressed={!query.trim()&&category===item.id} disabled={disabled}
            onClick={()=>{setCategory(item.id);setQuery('')}}>{item.label}</button>
        )}
      </div>
      {emojiItems.length?<div className="nova-emoji-grid" role="group" aria-label="Emojis disponíveis" onKeyDown={focusEmojiGrid}>
        {emojiItems.map(item=><button type="button" key={item.value} aria-label={item.label} title={item.label}
          disabled={disabled} onClick={()=>insert(item)}>
          {item.kind==='nova'?<img src={mascotStickerImage(item.id)!} width={28} height={28} alt="" decoding="async"/>:<span aria-hidden="true">{item.value}</span>}
        </button>)}
      </div>:<p role="status">Nenhum emoji encontrado. Tente outro nome.</p>}
      <p className="nova-emoji-count" role="status">{emojiItems.length} emoji{emojiItems.length===1?'':'s'}</p>
      {MASCOT_STICKERS_ENABLED?<p>Os emojis Nova usam a cabeça estática do mascote; as figurinhas animadas ficam na outra aba.</p>:null}
    </div>:null}
    {panelMode==='stickers'&&MASCOT_STICKERS_ENABLED ? <div id={panel} className="nova-sticker-picker">
      <div className="nova-sticker-picker-header">
        <strong>Escolha uma figurinha</strong>
        <span>Uma reação por comentário.</span>
      </div>
      <div className="nova-sticker-mode" role="group" aria-label="Coleções de figurinhas">
        <button type="button" aria-pressed={stickerGroup==='heads'} disabled={disabled} onClick={()=>{setStickerGroup('heads');setSelected('happy')}}>Expressões</button>
        <button type="button" aria-pressed={stickerGroup==='body'} disabled={disabled} onClick={()=>{setStickerGroup('body');setSelected('body-wave')}}>Corpo inteiro</button>
      </div>
      <div className="nova-sticker-grid" role="group" aria-label={stickerGroup==='heads'?'Expressões':'Gestos do mascote'} onKeyDown={focusEmojiGrid}>
        {(stickerGroup==='heads'?MASCOT_STICKERS:MASCOT_BODY_STICKERS).map(item => <button type="button" key={item.id}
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
  // Head and full-body clips play once, with their own verified duration.
  // Restore the poster so readers can explicitly replay, never loop forever.
  useEffect(() => {
    if (!active || !loaded) return
    const stop = window.setTimeout(() => {setPlaying(false); setLoaded(false)}, mascotStickerDuration(sticker.id)+150)
    return () => window.clearTimeout(stop)
  }, [active, loaded, sticker.id])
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

/** Inline Nova emojis use static allowlisted posters only; unknown tokens remain text. */
function InlineCommentText({body}:{body:string}){
  return <>{splitCommentEmojis(body).map((part,index)=>part.kind==='text'
    ?<Fragment key={index}>{part.text}</Fragment>
    :MASCOT_STICKERS_ENABLED
      ?<img key={index} className="nova-inline-emoji" src={mascotStickerImage(part.id)!} width={24} height={24} loading="lazy" decoding="async" alt={part.label} title={part.label}/>
      :<Fragment key={index}>{part.token}</Fragment>
  )}</>
}

/** Use React text rendering for every non-sticker comment. No HTML/URL parser. */
export function MascotCommentBody({body}: {body: string}) {
  const sticker = parseMascotSticker(body)
  if (!sticker) return <p className="nova-comment-text"><InlineCommentText body={body}/></p>
  if (!MASCOT_STICKERS_ENABLED) return <p>Figurinha Nova: {sticker.label}{sticker.mode === 'animated' ? ' (animada)' : ''}.</p>
  if (sticker.mode === 'animated') return <AnimatedMascotSticker key={body} sticker={sticker}/>
  return <figure className="nova-comment-sticker"><img src={mascotStickerImage(sticker.id)!}
    width={160} height={160} alt={'Mascote Nova: ' + sticker.label} loading="lazy" decoding="async" /></figure>
}
