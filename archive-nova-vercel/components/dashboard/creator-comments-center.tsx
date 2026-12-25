'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'
import { NovaHeader } from '@/components/shared/nova-header'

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

export function CreatorCommentsCenter() {
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'creator-comments')
  if(!ready)return <><NovaHeader title="Comentários"/><main className="creator-comments-v49"><div className="studio-loading"><h1>Carregando sessão…</h1></div></main></>
  if(!viewer||!supabase)return <><NovaHeader title="Comentários"/><main className="creator-comments-v49"><div className="writer-home-empty"><h1>Entre para acessar seus comentários.</h1><Link className="primary-button" href="/explore?auth=login&return=/dashboard/comments">Entrar</Link></div></main></>
  return <CommentsSession key={viewer.epoch} supabase={supabase} viewer={viewer}/>
}
function CommentsSession({supabase,viewer}:{supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const rpc=usePrivateRpc(supabase,viewer),{isCurrent}=viewer
  const [comments, setComments] = useState<CommentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [failure,setFailure]=useState(false)
  const [query, setQuery] = useState('')
  const [replying, setReplying] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const [notice, setNotice] = useState('')
  const [busy,setBusy]=useState(false)
  const request=useRef(0),lock=useRef(false),selection=useRef({id:replying,text:reply,revision:0})
  const choose=(id:string|null)=>{selection.current={id,text:'',revision:selection.current.revision+1};setReplying(id);setReply('')}
  const edit=(text:string)=>{selection.current={...selection.current,text};setReply(text)}

  const load = useCallback(async () => {
    const current=++request.current
    setLoading(true);setFailure(false)
    const { data, error } = await rpc('creator_comment_center', { limit_count: 300 })
    if(!isCurrent()||request.current!==current)return
    if(error){setComments([]);setFailure(true)}else setComments(Array.isArray(data)?data as unknown as CommentRow[]:[])
    setLoading(false)
  }, [rpc,isCurrent])

  useEffect(() => { void load();return()=>{request.current++} }, [load])

  async function sendReply(target: CommentRow) {
    const snapshot=selection.current,text=snapshot.text.trim()
    if (!isCurrent()||lock.current||snapshot.id!==target.id||!text) return
    lock.current=true;setBusy(true);setNotice('')
    try{
      const { error } = await rpc('creator_reply_comment', { target_comment: target.id, reply_body: text })
      if(!isCurrent())return
      if(error){setNotice('Não foi possível responder este comentário.');return}
      if(selection.current.id===snapshot.id&&selection.current.revision===snapshot.revision&&selection.current.text===snapshot.text)choose(null)
      setNotice('Resposta publicada.');void load()
    }finally{lock.current=false;if(isCurrent())setBusy(false)}
  }

  const filtered = comments.filter((comment) => {
    const haystack = `${comment.work_title} ${comment.chapter_title} ${comment.display_name} ${comment.username} ${comment.body}`.toLowerCase()
    return haystack.includes(query.trim().toLowerCase())
  })

  return <><NovaHeader title="Comentários"/><main className="creator-comments-v49">
    <header className="creator-comments-hero"><div><p className="eyebrow">Writer Experience</p><h1>Todos os comentários, num só lugar.</h1><p>Leia, filtre e responda sem abrir obra por obra.</p></div><div><Link className="secondary-button" href="/write">Writer Home</Link><Link className="secondary-button" href="/dashboard">Studio</Link></div></header>
    <div className="creator-comments-search"><input type="search" aria-label="Buscar comentários" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar obra, capítulo, leitor ou texto…"/><span>{filtered.length} comentário(s)</span></div>
    {failure?<div role="alert"><p>Não foi possível carregar seus comentários.</p><button className="secondary-button" type="button" onClick={()=>void load()}>Tentar novamente</button></div>:loading ? <div className="studio-loading"><span/><h2>Buscando conversas…</h2></div> : <section className="creator-comments-list">{filtered.map((comment) => <article key={comment.id}><header><div className="avatar">{comment.username.slice(0,1).toUpperCase()}</div><div><strong>{comment.display_name}</strong><span>@{comment.username} · {new Date(comment.created_at).toLocaleString('pt-BR')}</span></div><Link href={`/works/${comment.work_id}`}>{comment.work_title}</Link></header><div className="creator-comment-context">Cap. {comment.chapter_number} · {comment.chapter_title || 'Sem título'}</div><p>{comment.body}</p>{replying === comment.id ? <div className="creator-comment-reply"><textarea aria-label="Sua resposta" rows={3} value={reply} onChange={(event) => edit(event.target.value)} placeholder="Responder como autor…"/><div><button type="button" onClick={() => choose(null)}>Cancelar</button><button className="primary-button" type="button" disabled={busy||!reply.trim()} onClick={() => void sendReply(comment)}>Responder</button></div></div> : <button className="ghost-button" type="button" onClick={() => choose(comment.id)}>Responder</button>}</article>)}{!filtered.length ? <div className="writer-home-empty"><span>☵</span><h2>Nenhum comentário encontrado.</h2><p>Quando leitores comentarem suas obras, a conversa aparecerá aqui.</p></div> : null}</section>}
    {notice ? <div className="writer-xp-notice" role="status">{notice}</div> : null}
  </main></>
}
