'use client'

import Link from 'next/link'
import { useUiLocale } from '@/components/shared/ui-locale'
import { FormEvent, useEffect, useId, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  answerHelp, helpSearch, sanitizePublicFaq, HELP_QUERY_LIMIT, FAQ_FETCH_LIMIT,
  type HelpResult, type PublicFaq,
} from '@/lib/nova-sachelp'

const enabled = process.env.NEXT_PUBLIC_NOVA_MASCOT_PREVIEW === 'true'
type Mode='help'|'search'
const quickQuestions = [
  {pt:'O Archive é gratuito?',en:'Is Archive Nova free?'},
  {pt:'Meus rascunhos ficam salvos?',en:'Are my drafts saved?'},
  {pt:'Onde fica minha biblioteca?',en:'Where is my library?'}
]

/** An optional public FAQ search; the normal authenticated SAC is independent. */
export function NovaHelpAssistant({supabase, openTicket, disabled=false}:{
  supabase: SupabaseClient | null
  openTicket?: ()=>void
  disabled?: boolean
}) {
  const {locale}=useUiLocale(),en=locale==='en'
  const tr=(pt:string,english:string)=>en?english:pt
  const [open,setOpen] = useState(false),panelId=useId()
  if (!enabled) return null
  return <section className="nova-help-card" aria-label={tr("Assistente de ajuda do Archive Nova","Archive Nova help guide")}>
    <header className={'nova-help-header'+(open?' nova-help-expanded':'')}>
      {!open?<img src="/nova-mascot/visit-recommend-poster.webp" width={68} height={68} alt="" loading="lazy" decoding="async" />:null}
      <div><p className="eyebrow">{tr("NovaCare · guia de ajuda","NovaCare · help guide")}</p><h2>{tr("Converse com o guardião Nova","Ask Nova, the archive guardian")}</h2><p>{tr("Encontre uma resposta da central de ajuda ou descubra uma obra.","Find an answer in the published help center or prepare a search for a story.")}</p></div>
      <button type="button" className="secondary-button" aria-expanded={open} aria-controls={panelId} onClick={()=>setOpen(value=>!value)}>
        {open ? tr('Recolher ajuda','Close help') : tr('Perguntar ao mascote','Ask the mascot')}
      </button>
    </header>
    {open ? <AssistantPanel id={panelId} supabase={supabase} openTicket={openTicket} disabled={disabled} /> : null}
  </section>
}

function AssistantPanel({id,supabase,openTicket,disabled}:{
  id:string;supabase: SupabaseClient | null;openTicket?:()=>void;disabled:boolean
}) {
  const {locale}=useUiLocale(),en=locale==='en'
  const tr=(pt:string,english:string)=>en?english:pt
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

  return <div className="nova-help-panel" id={id}>
    <div className="nova-help-modes" role="group" aria-label={tr("Tipo de ajuda","Help type")}>
      <button type="button" aria-pressed={mode==='help'} onClick={()=>selectMode('help')}>{tr("Dúvida sobre o site","Site question")}</button>
      <button type="button" aria-pressed={mode==='search'} onClick={()=>selectMode('search')}>{tr("Encontrar obras","Find stories")}</button>
    </div>
    <p className="nova-help-disclosure">{tr("Este assistente consulta somente o FAQ publicado e os caminhos conhecidos do site; não é uma IA treinada nem substitui a equipe de atendimento.","This guide only consults the published FAQ and known site destinations. It is not a trained AI and does not replace the support team. Published answers retain their original language.")}</p>
    <div className="nova-help-answer" role="status" aria-live="polite">
      <img src={portrait} width={96} height={96} alt="" decoding="async" />
      <div className="nova-help-answer-body">
        {pending!==null ? <p>{tr("Consultando a central de ajuda…","Checking published help…")}</p>
          : result ? <Result result={result} unavailable={faqState==='error'} />
          : <p>{mode==='help'?tr('Olá! Faça uma pergunta sobre o Archive Nova. Se não souber, eu te mostro como falar com a equipe.','Hello! Ask about Archive Nova. If there is no matching answer, you can contact the support team.'):tr('Que obra você procura? Informe um título, autor, fandom ou tag. Você poderá abrir a busca do Archive Nova.','Looking for a work? Enter a title, author, fandom or tag. You can open the Archive Nova search.')}</p>}
      </div>
    </div>
    <form className="nova-help-form" onSubmit={submit}>
      <label htmlFor={inputId}>{mode==='help'?tr('Sua dúvida','Your question'):tr('Título, autor, fandom ou tag','Title, author, fandom or tag')}</label>
      <div className="nova-help-input-row">
        <input id={inputId} ref={input} type="text" autoComplete="off" value={query}
          onChange={event=>setQuery(event.target.value)} maxLength={HELP_QUERY_LIMIT}
          placeholder={mode==='help'?tr('Ex.: onde ficam os rascunhos?','E.g. where are my drafts?'):tr('Ex.: uma história que você quer ler','E.g. a story you want to read')}
          aria-describedby={noticeId} required />
        <button type="submit" className="primary-button" disabled={!query.trim()}>{mode==='help'?tr('Perguntar','Ask'):tr('Preparar busca','Prepare search')}</button>
      </div>
      <small id={noticeId}>{tr("Não informe senhas, códigos de acesso, e-mails ou outros dados pessoais. O assistente não envia nem salva a sua dúvida. Ao abrir uma busca, o termo será usado na busca normal do site.","Do not enter passwords, access codes, email addresses or other personal data. The guide does not send or save your question. Opening a search uses the term in the regular site search.")}</small>
    </form>
    {mode==='help' ? <div className="nova-help-suggestions" role="group" aria-label={tr("Sugestões de dúvidas","Suggested questions")}>{quickQuestions.map(question=><button key={question.pt} type="button" onClick={()=>ask(question.pt)}>{en?question.en:question.pt}</button>)}</div> : null}
    <footer className="nova-help-footer">
      <span>{tr("Precisa de atendimento específico?","Need account-specific support?")}</span>
      {openTicket ? <button type="button" className="secondary-button" disabled={disabled} onClick={openTicket}>{tr("Falar com a equipe do SAC","Contact the support team")}</button>
        : <Link className="secondary-button" href="/explore?auth=login&return=/sac" prefetch={false}>{tr("Entrar para falar com a equipe","Sign in to contact the team")}</Link>}
      <Link href="/faq" prefetch={false}>{tr("Ver FAQ completo","Read the full FAQ")}</Link>
    </footer>
  </div>
}

function Result({result,unavailable}:{result:HelpResult;unavailable:boolean}) {
  const {locale}=useUiLocale(),en=locale==='en'
  const tr=(pt:string,english:string)=>en?english:pt
  switch(result.kind){
    case 'faq': return <>
      <p>{result.items.length===1?tr('Encontrei uma resposta relacionada no FAQ publicado.','One related answer was found in the published FAQ.'):tr('Encontrei estas perguntas relacionadas no FAQ publicado.','These related questions were found in the published FAQ.')}</p>
      {result.items.map(item=><article className="nova-help-faq" key={item.id}>
        <small>FAQ · {item.category}</small><strong>{item.question}</strong>
        <p>{item.answer.length>3000?item.answer.slice(0,3000)+tr('… (trecho; consulte o FAQ completo)','… (excerpt; see the full FAQ)'):item.answer}</p>
      </article>)}
    </>
    case 'route': return <><p>{en?'A known Archive Nova destination matches your question. Open it or contact the support team for account-specific help.':result.message}</p><Link className="secondary-button" href={result.link.href} prefetch={false}>{en?'Open matching site area':result.link.label}</Link></>
    case 'search': return <><p>{tr("Posso abrir a busca do Archive Nova pelo termo ","You can open the Archive Nova search for ")}<strong>{result.term}</strong>. {tr("Não fiz uma consulta ainda.","No search has run yet.")}</p><Link className="secondary-button" href={result.link.href} prefetch={false}>{tr(result.link.label,"Open Archive search")}</Link></>
    case 'private': return <p>{tr("Por segurança, não uso esse conteúdo. Reformule a dúvida ou busca sem senhas, contatos, códigos ou dados pessoais.","For safety, this content is not used. Rephrase without passwords, contact information, codes or other personal data.")}</p>
    case 'human': return <p>{tr("Essa situação pode depender da sua conta ou de uma análise da equipe. Não consigo confirmar seu caso pelo FAQ. Abra um chamado no SAC.","This situation may depend on your account or a team review. The FAQ cannot verify your case. Open a support ticket.")}</p>
    default: return <p>{unavailable?tr('O FAQ não está disponível neste momento.','The FAQ is unavailable right now.'):tr('Não encontrei uma resposta suficientemente relacionada.','No sufficiently related answer was found.')} {tr('Tente outras palavras ou fale com a equipe do SAC.','Try other words or contact the support team.')}</p>
  }
}
