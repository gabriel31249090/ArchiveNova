'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'
import { NovaHeader } from '@/components/shared/nova-header'
import { useUiLocale } from '@/components/shared/ui-locale'

type CommentRow = {
  id: string
  chapter_id: string
  parent_id: string | null
  body: string
  created_at: string
  work_id: string
  work_title: string
  chapter_number: number
  chapter_title: string
  user_id: string
  username: string
  display_name: string
}
type ReplyDraft = {text:string;revision:number}
const REPLY_LIMIT=10000
const lengthOf=(text:string)=>Array.from(text.trim()).length

export function CreatorCommentsCenter() {
  const {locale}=useUiLocale()
  const l=(pt:string,en:string)=>locale==='en'?en:pt
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'creator-comments')
  if(!ready)return <><NovaHeader title={l('Comentários','Comments')}/><main className="creator-comments-v49"><div className="studio-loading" role="status"><h1>{l('Carregando sessão…','Loading session…')}</h1></div></main></>
  if(!viewer||!supabase)return <><NovaHeader title={l('Comentários','Comments')}/><main className="creator-comments-v49"><div className="writer-home-empty"><h1>{l('Entre para acessar seus comentários.','Sign in to access your comments.')}</h1><Link className="primary-button" href="/explore?auth=login&return=/dashboard/comments">{l('Entrar','Sign in')}</Link></div></main></>
  return <CommentsSession key={viewer.epoch} supabase={supabase} viewer={viewer}/>
}
function CommentsSession({supabase,viewer}:{supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {locale}=useUiLocale()
  const l=(pt:string,en:string)=>locale==='en'?en:pt
  const num=(n:number)=>n.toLocaleString(locale)
  const rpc=usePrivateRpc(supabase,viewer),{isCurrent}=viewer
  const [comments, setComments] = useState<CommentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [failure,setFailure]=useState(false)
  const [query, setQuery] = useState('')
  const [replying, setReplying] = useState<string | null>(null)
  const [replyDrafts,setReplyDrafts]=useState<Record<string,ReplyDraft>>({})
  const [notice,setNotice]=useState<{id:string;kind:'error'|'success'}|null>(null)
  const [busy,setBusy]=useState(false)
  // Only in this keyed, verified account session. Never store replies in localStorage.
  const request=useRef(0),lock=useRef(false),draftRef=useRef<Record<string,ReplyDraft>>({}),selection=useRef<string|null>(null),restoreFocus=useRef<string|null>(null)
  const choose=(id:string|null)=>{selection.current=id;setReplying(id)}
  const closeReply=(id:string)=>{restoreFocus.current=id;choose(null)}
  useEffect(()=>{
    if(!isCurrent())return
    if(replying)document.getElementById('reply-text-'+replying)?.focus({preventScroll:true})
    else if(restoreFocus.current){document.getElementById('reply-open-'+restoreFocus.current)?.focus({preventScroll:true});restoreFocus.current=null}
  },[replying,isCurrent])
  const edit=(id:string,text:string)=>{
    const next={...draftRef.current,[id]:{text,revision:(draftRef.current[id]?.revision||0)+1}}
    draftRef.current=next;setReplyDrafts(next)
  }

  const load = useCallback(async () => {
    const current=++request.current
    setLoading(true);setFailure(false)
    try{
      const { data, error } = await rpc('creator_comment_center', { limit_count: 300 })
      if(!isCurrent()||request.current!==current)return
      if(error)throw new Error('comments unavailable')
      setComments(Array.isArray(data)?data as unknown as CommentRow[]:[])
    }catch{
      if(isCurrent()&&request.current===current){setComments([]);setFailure(true)}
    }finally{if(isCurrent()&&request.current===current)setLoading(false)}
  }, [rpc,isCurrent])

  useEffect(() => { void load();return()=>{request.current++} }, [load])

  async function sendReply(target: CommentRow) {
    const snapshot=draftRef.current[target.id],text=snapshot?.text.trim()||''
    if (!isCurrent()||lock.current||selection.current!==target.id||!text||lengthOf(text)>REPLY_LIMIT) return
    lock.current=true;setBusy(true);setNotice(null)
    try{
      const { error } = await rpc('creator_reply_comment', { target_comment: target.id, reply_body: text })
      if(!isCurrent())return
      if(error)throw new Error('reply unavailable')
      // Only clear the exact revision that was sent. Other replies and newer
      // edits remain in memory even if a filter or selection changed.
      if(draftRef.current[target.id]===snapshot){
        const next={...draftRef.current};delete next[target.id]
        draftRef.current=next;setReplyDrafts(next)
        if(selection.current===target.id)choose(null)
      }
      setNotice({id:target.id,kind:'success'});void load()
    }catch{
      if(isCurrent())setNotice({id:target.id,kind:'error'})
    }finally{lock.current=false;if(isCurrent())setBusy(false)}
  }

  const filtered = comments.filter((comment) => {
    const haystack = `${comment.work_title} ${comment.chapter_title} ${comment.display_name} ${comment.username} ${comment.body}`.toLocaleLowerCase(locale)
    return haystack.includes(query.trim().toLocaleLowerCase(locale))
  })
  const draftCount=Object.values(replyDrafts).filter(draft=>draft.text.trim()).length

  return <><NovaHeader title={l('Comentários','Comments')}/><main className="creator-comments-v49">
    <header className="creator-comments-hero"><div><p className="eyebrow">Writer Experience</p><h1>{l('Todos os comentários, num só lugar.','All comments in one place.')}</h1><p>{l('Leia, filtre e responda sem abrir obra por obra.','Read, filter and reply without opening each work.')}</p></div><div><Link className="secondary-button" href="/write">Writer Home</Link><Link className="secondary-button" href="/dashboard">Studio</Link></div></header>
    <div className="creator-comments-search">
      <label htmlFor="creator-comment-search">{l('Buscar comentários','Search comments')}</label>
      <input id="creator-comment-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={l('Buscar obra, capítulo, leitor ou texto…','Search by work, chapter, reader or text…')}/>
      {!loading&&!failure?<span role="status">{num(filtered.length)} / {num(comments.length)} {l('comentários','comments')}</span>:null}
      <button className="secondary-button" type="button" disabled={loading} onClick={()=>void load()}>{l('Atualizar','Refresh')}</button>
    </div>
    {draftCount>0?<p className="creator-comments-draft-note" role="status">{num(draftCount)} {l('rascunho(s) de resposta nesta sessão. Não serão salvos após sair da página.','reply draft(s) in this session. They will not be saved after leaving the page.')}</p>:null}
    {notice ? <div className="creator-comments-notice" role={notice.kind==='error'?'alert':'status'}>{notice.kind==='error'?l('Não foi possível responder este comentário. Seu rascunho foi preservado.','Could not reply to this comment. Your draft has been preserved.'):l('Resposta publicada.','Reply published.')}</div> : null}
    {failure?<div className="creator-comments-notice" role="alert"><p>{l('Não foi possível carregar seus comentários.','Could not load your comments.')}</p><button className="secondary-button" type="button" onClick={()=>void load()}>{l('Tentar novamente','Try again')}</button></div>:loading ? <div className="studio-loading" role="status"><span/><h2>{l('Buscando conversas…','Loading conversations…')}</h2></div> : <section className="creator-comments-list" aria-label={l('Conversas das suas obras','Conversations on your works')}>{filtered.map((comment) => {
      const reply=replyDrafts[comment.id]?.text||'',count=lengthOf(reply),hasDraft=Boolean(reply.trim())
      const open=replying===comment.id
      return <article key={comment.id}>
        <header><div className="avatar" aria-hidden="true">{comment.username.slice(0,1).toUpperCase()}</div><div><strong>{comment.display_name}</strong><span>@{comment.username} · <time dateTime={comment.created_at}>{new Date(comment.created_at).toLocaleString(locale)}</time></span></div><Link href={`/works/${comment.work_id}`}>{comment.work_title}</Link></header>
        <div className="creator-comment-context">{l('Cap.','Ch.')} {num(comment.chapter_number)} · {comment.chapter_title || l('Sem título','Untitled')}{comment.parent_id?' · '+l('Resposta','Reply'):''}</div>
        <p>{comment.body}</p>
        {open ? <div className="creator-comment-reply" id={'reply-'+comment.id} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();closeReply(comment.id)}}}>
          <label htmlFor={'reply-text-'+comment.id}>{l('Sua resposta','Your reply')}</label>
          <textarea id={'reply-text-'+comment.id} rows={3} value={reply} onChange={(event) => edit(comment.id,event.target.value)} placeholder={l('Responder como autor…','Reply as the author…')} aria-describedby={'reply-hint-'+comment.id}/>
          <small id={'reply-hint-'+comment.id}>{num(count)} / {num(REPLY_LIMIT)} {l('caracteres','characters')} · {l('A resposta será publicada na conversa; fechar mantém o rascunho nesta sessão.','Your reply will be published in the conversation; closing keeps this session draft.')}</small>
          {notice?.id===comment.id&&notice.kind==='error'?<small className="creator-comment-error">{l('Não enviada. Tente novamente.','Not sent. Try again.')}</small>:null}
          <div><button type="button" onClick={() => closeReply(comment.id)}>{l('Fechar','Close')}</button><button className="primary-button" type="button" disabled={busy||!reply.trim()||count>REPLY_LIMIT} onClick={() => void sendReply(comment)}>{busy?l('Enviando…','Sending…'):l('Responder','Reply')}</button></div>
        </div> : <div className="creator-comment-action"><button id={'reply-open-'+comment.id} className="ghost-button" type="button" aria-expanded={false} onClick={() => choose(comment.id)}>{l('Responder','Reply')}</button>{hasDraft?<span>{l('Rascunho nesta sessão','Session draft')}</span>:null}</div>}
      </article>
    })}{!filtered.length ? <div className="writer-home-empty"><span aria-hidden="true">☵</span><h2>{comments.length?l('Nenhum comentário encontrado.','No matching comments.'):l('Nenhum comentário ainda.','No comments yet.')}</h2><p>{comments.length?l('Altere ou limpe sua busca.','Change or clear your search.'):l('Quando leitores comentarem suas obras, a conversa aparecerá aqui.','When readers comment on your works, the conversation will appear here.')}</p>{comments.length?<button className="secondary-button" type="button" onClick={()=>setQuery('')}>{l('Limpar busca','Clear search')}</button>:null}</div> : null}</section>}
  </main></>
}
