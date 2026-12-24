'use client'

import Link from 'next/link'
import { FormEvent, useEffect, useId, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  answerHelp, helpSearch, sanitizePublicFaq, HELP_QUERY_LIMIT, FAQ_FETCH_LIMIT,
  type HelpResult, type PublicFaq,
} from '@/lib/nova-sachelp'

const enabled = process.env.NEXT_PUBLIC_NOVA_MASCOT_PREVIEW === 'true'
type Mode='help'|'search'
const quickQuestions = ['O Archive é gratuito?', 'Meus rascunhos ficam salvos?', 'Onde fica minha biblioteca?']

/** An optional public FAQ search; the normal authenticated SAC is independent. */
export function NovaHelpAssistant({supabase, openTicket, disabled=false}:{
  supabase: SupabaseClient | null
  openTicket?: ()=>void
  disabled?: boolean
}) {
  const [open,setOpen] = useState(false)
  if (!enabled) return null
  return <section className="nova-help-card" aria-label="Assistente de ajuda do Archive Nova">
    <header className="nova-help-header">
      <img src="/nova-mascot/sticker-happy-poster.webp" width={68} height={68} alt="" loading="lazy" decoding="async" />
      <div><p className="eyebrow">NovaCare · ajuda automática</p><h2>Converse com o guardião Nova</h2><p>Encontre uma resposta da central de ajuda ou descubra uma obra.</p></div>
      <button type="button" className="secondary-button" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>
        {open ? 'Recolher ajuda' : 'Perguntar ao mascote'}
      </button>
    </header>
    {open ? <AssistantPanel supabase={supabase} openTicket={openTicket} disabled={disabled} /> : null}
  </section>
}

function AssistantPanel({supabase,openTicket,disabled}:{
  supabase: SupabaseClient | null;openTicket?:()=>void;disabled:boolean
}) {
  const inputId=useId(), noticeId=useId()
  const [mode,setMode]=useState<Mode>('help')
  const [query,setQuery]=useState('')
  const [result,setResult]=useState<HelpResult|null>(null)
  const [faqState,setFaqState]=useState<'idle'|'loading'|'ready'|'error'>('idle')
  const [items,setItems]=useState<PublicFaq[]>([])
  const [pending,setPending]=useState<string|null>(null)
  const input=useRef<HTMLInputElement>(null)
  const activeMode=useRef<Mode>('help')

  // One bounded published-only query, independent of the words the visitor
  // types. Aborted on collapse/unmount/account change; never store questions.
  useEffect(()=>{
    if(!supabase){setFaqState('error');return}
    const controller=new AbortController()
    setFaqState('loading')
    // The explicit published predicate also hides admin-only drafts from staff.
    void supabase.from('faq_items').select('id,category,question,answer,position,published')
      .eq('published',true).order('position').limit(FAQ_FETCH_LIMIT).abortSignal(controller.signal)
      .then(({data,error})=>{
        if(controller.signal.aborted)return
        if(error){setFaqState('error');return}
        setItems(sanitizePublicFaq(data));setFaqState('ready')
      }).then(undefined,()=>{
        if(!controller.signal.aborted)setFaqState('error')
      })
    return()=>controller.abort()
  },[supabase])

  useEffect(()=>{
    if(pending!==null && (faqState==='ready'||faqState==='error')){
      const value=pending
      setPending(null)
      if(activeMode.current==='help')setResult(answerHelp(value,faqState==='ready'?items:[]))
    }
  },[pending,faqState,items])

  function selectMode(next:Mode){
    if(next===mode)return
    activeMode.current=next
    setMode(next);setResult(null);setPending(null);setQuery('')
    requestAnimationFrame(()=>input.current?.focus())
  }
  function ask(value:string){
    const clean=value.trim()
    if(!clean)return
    if(mode==='search'){
      setResult(helpSearch(clean));setQuery('');return
    }
    // Never retain a detected secret while waiting for the FAQ. Individual
    // support issues need no retrieval.
    const preliminary=answerHelp(clean,[])
    if(preliminary.kind==='private'||preliminary.kind==='human'){setResult(preliminary);setPending(null);setQuery('');return}
    if(faqState==='loading'||faqState==='idle'){setPending(clean);setQuery('');setResult(null);return}
    setResult(answerHelp(clean,faqState==='ready'?items:[]));setQuery('');setPending(null)
  }
  function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();ask(query)}
  const face = pending!==null ? 'thinking' : result?.kind==='private' ? 'surprised'
    : result?.kind==='unknown'||result?.kind==='human' ? 'sad' : result ? 'happy' : 'thinking'

  const portrait = result?.kind==='search' ? '/nova-mascot/visit-paper-note-poster.webp'
    : result?.kind==='human' ? '/nova-mascot/visit-writing-note-poster.webp'
    : '/nova-mascot/sticker-'+face+'-poster.webp'

  return <div className="nova-help-panel">
    <div className="nova-help-modes" role="group" aria-label="Tipo de ajuda">
      <button type="button" aria-pressed={mode==='help'} onClick={()=>selectMode('help')}>Dúvida sobre o site</button>
      <button type="button" aria-pressed={mode==='search'} onClick={()=>selectMode('search')}>Encontrar obras</button>
    </div>
    <p className="nova-help-disclosure">Este assistente consulta somente o FAQ publicado e os caminhos conhecidos do site; não é uma IA treinada nem substitui a equipe de atendimento.</p>
    <div className="nova-help-answer" role="status" aria-live="polite">
      <img src={portrait} width={96} height={96} alt="" decoding="async" />
      <div className="nova-help-answer-body">
        {pending!==null ? <p>Consultando a central de ajuda…</p>
          : result ? <Result result={result} unavailable={faqState==='error'} />
          : <p>{mode==='help'?'Olá! Faça uma pergunta sobre o Archive Nova. Se não souber, eu te mostro como falar com a equipe.':'Que obra você procura? Informe um título, autor, fandom ou tag. Você poderá abrir a busca do Archive Nova.'}</p>}
      </div>
    </div>
    <form className="nova-help-form" onSubmit={submit}>
      <label htmlFor={inputId}>{mode==='help'?'Sua dúvida':'Título, autor, fandom ou tag'}</label>
      <div className="nova-help-input-row">
        <input id={inputId} ref={input} type="text" autoComplete="off" value={query}
          onChange={event=>setQuery(event.target.value)} maxLength={HELP_QUERY_LIMIT}
          placeholder={mode==='help'?'Ex.: onde ficam os rascunhos?':'Ex.: uma história que você quer ler'}
          aria-describedby={noticeId} required />
        <button type="submit" className="primary-button" disabled={!query.trim()}>{mode==='help'?'Perguntar':'Preparar busca'}</button>
      </div>
      <small id={noticeId}>Não informe senhas, códigos de acesso, e-mails ou outros dados pessoais. O assistente não envia nem salva a sua dúvida. Ao abrir uma busca, o termo será usado na busca normal do site.</small>
    </form>
    {mode==='help' ? <div className="nova-help-suggestions" role="group" aria-label="Sugestões de dúvidas">{quickQuestions.map(question=><button key={question} type="button" onClick={()=>ask(question)}>{question}</button>)}</div> : null}
    <footer className="nova-help-footer">
      <span>Precisa de atendimento específico?</span>
      {openTicket ? <button type="button" className="secondary-button" disabled={disabled} onClick={openTicket}>Falar com a equipe do SAC</button>
        : <Link className="secondary-button" href="/explore?auth=login&return=/sac" prefetch={false}>Entrar para falar com a equipe</Link>}
      <Link href="/faq" prefetch={false}>Ver FAQ completo</Link>
    </footer>
  </div>
}

function Result({result,unavailable}:{result:HelpResult;unavailable:boolean}) {
  switch(result.kind){
    case 'faq': return <>
      <p>{result.items.length===1?'Encontrei uma resposta relacionada no FAQ publicado.':'Encontrei estas perguntas relacionadas no FAQ publicado.'}</p>
      {result.items.map(item=><article className="nova-help-faq" key={item.id}>
        <small>FAQ · {item.category}</small><strong>{item.question}</strong>
        <p>{item.answer.length>3000?item.answer.slice(0,3000)+'… (trecho; consulte o FAQ completo)':item.answer}</p>
      </article>)}
    </>
    case 'route': return <><p>{result.message}</p><Link className="secondary-button" href={result.link.href} prefetch={false}>{result.link.label}</Link></>
    case 'search': return <><p>Posso abrir a busca do Archive Nova pelo termo <strong>{result.term}</strong>. Não fiz uma consulta ainda.</p><Link className="secondary-button" href={result.link.href} prefetch={false}>{result.link.label}</Link></>
    case 'private': return <p>Por segurança, não uso esse conteúdo. Reformule a dúvida ou busca sem senhas, contatos, códigos ou dados pessoais.</p>
    case 'human': return <p>Essa situação pode depender da sua conta ou de uma análise da equipe. Não consigo confirmar seu caso pelo FAQ. Abra um chamado no SAC.</p>
    default: return <p>{unavailable?'O FAQ não está disponível neste momento.':'Não encontrei uma resposta suficientemente relacionada.'} Tente outras palavras ou fale com a equipe do SAC.</p>
  }
}
