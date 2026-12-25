'use client'

import { sanitizeStoryHtml } from '@/lib/safe-story-html'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'

type BetaChapter = { id: string; title: string; position: number; content_html: string; word_count: number }
type BetaDraft = { draft_id: string; title: string; invite_id: string; chapters: BetaChapter[] }

export function BetaReader({ token }: { token: string }) {
  const supabase = useMemo(() => createClient(), [])
  const {ready,viewer}=usePrivateViewer(supabase,'beta:'+token)
  if(!ready)return <BetaLoading/>
  if(!viewer)return <main className="beta-reader-v49 gate"><span>✦</span><p className="eyebrow">Leitura beta privada</p><h1>Entre para abrir este convite.</h1><p>O link não publica o rascunho. A leitura fica vinculada à sua conta.</p><Link className="primary-button large" href={`/explore?auth=login&return=${encodeURIComponent('/beta/'+token)}`}>Entrar no Archive Nova</Link></main>
  return <BetaSession key={token+':'+viewer.epoch} token={token} supabase={supabase} viewer={viewer}/>
}
function BetaLoading(){return <main className="beta-reader-v49 gate"><span>✦</span><h1>Abrindo leitura beta…</h1><p>Validando seu convite privado.</p></main>}
function BetaSession({token,supabase,viewer}:{token:string;supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {isCurrent}=viewer,rpc=usePrivateRpc(supabase,viewer)
  const [loading,setLoading]=useState(true),[claimNeeded,setClaimNeeded]=useState(false),[busy,setBusy]=useState(false)
  const [draft,setDraft]=useState<BetaDraft|null>(null),[chapterId,setChapterId]=useState('')
  const [feedback,setFeedback]=useState(''),[anchor,setAnchor]=useState(''),[notice,setNotice]=useState('')
  const action=useRef(false),version=useRef(0),chapterRef=useRef(chapterId),feedbackRef=useRef(feedback),anchorRef=useRef(anchor)
  chapterRef.current=chapterId;feedbackRef.current=feedback;anchorRef.current=anchor
  const chapterDrafts=useRef(new Map<string,{feedback:string;anchor:string}>())
  async function loadPreview(){
    if(!isCurrent())return
    const seq=++version.current
    setLoading(true);setDraft(null)
    const {data,error}=await rpc('writer_beta_preview',{invite_token:token})
    if(!isCurrent()||seq!==version.current)return
    const next=data as BetaDraft|null
    if(error||!next||!Array.isArray(next.chapters)){setClaimNeeded(true);setLoading(false);return}
    setDraft(next)
    setChapterId(current=>next.chapters.some(ch=>ch.id===current)?current:next.chapters[0]?.id||'')
    setClaimNeeded(false);setLoading(false)
  }
  useEffect(()=>{void loadPreview();return()=>{version.current++}},[rpc,isCurrent,token])
  async function claim(){
    if(action.current||!isCurrent())return
    action.current=true;setBusy(true)
    try{
      const {error}=await rpc('writer_claim_beta_invite',{invite_token:token})
      if(!isCurrent())return
      if(error){setNotice(error.message.includes('OWNER_CANNOT')?'O autor não precisa reivindicar o próprio convite.':'Este convite expirou, foi revogado ou já pertence a outro leitor.');return}
      await loadPreview()
    }finally{action.current=false;if(isCurrent())setBusy(false)}
  }
  function selectChapter(id:string){
    if(id===chapterRef.current||!isCurrent())return
    chapterDrafts.current.set(chapterRef.current,{feedback:feedbackRef.current,anchor:anchorRef.current})
    const stored=chapterDrafts.current.get(id)
    setChapterId(id);setFeedback(stored?.feedback||'');setAnchor(stored?.anchor||'')
  }
  async function sendFeedback(){
    if(!feedback.trim()||action.current||!isCurrent())return
    const chapter=chapterId,text=feedback,excerpt=anchor
    action.current=true;setBusy(true)
    try{
      const {error}=await rpc('writer_beta_leave_feedback',{invite_token:token,target_chapter:chapter||null,feedback_body:text.trim(),feedback_anchor:excerpt.trim()||null})
      if(!isCurrent())return
      if(error){setNotice('Não foi possível enviar o feedback.');return}
      if(chapterRef.current===chapter&&feedbackRef.current===text&&anchorRef.current===excerpt){setFeedback('');setAnchor('');chapterDrafts.current.delete(chapter)}
      else{const previous=chapterDrafts.current.get(chapter);if(previous?.feedback===text&&previous.anchor===excerpt)chapterDrafts.current.delete(chapter)}
      setNotice('Feedback enviado ao autor. Obrigado por revisar!')
    }finally{action.current=false;if(isCurrent())setBusy(false)}
  }
  if(loading)return <BetaLoading/>
  if (claimNeeded) return <main className="beta-reader-v49 gate"><span>✦</span><p className="eyebrow">Convite de leitor beta</p><h1>Este autor quer sua opinião.</h1><p>Ao aceitar, o convite ficará vinculado à sua conta e você poderá ler o rascunho enquanto ele estiver ativo.</p><button className="primary-button large" type="button" disabled={busy} onClick={() => void claim()}>Aceitar convite</button>{notice ? <p className="form-error">{notice}</p> : null}</main>
  if (!draft) return null

  const chapter = draft.chapters.find((item) => item.id === chapterId) || draft.chapters[0]
  return <main className="beta-reader-v49">
    <header><Link href="/">✦ Archive Nova</Link><div><span>LEITURA BETA · PRIVADA</span><strong>{draft.title || 'Rascunho sem título'}</strong></div><Link href="/home">Sair</Link></header>
    <div className="beta-reader-layout"><aside><p className="eyebrow">Capítulos</p>{draft.chapters.map((item) => <button type="button" className={item.id === chapter?.id ? 'active' : ''} key={item.id} onClick={() => selectChapter(item.id)}><b>{String(item.position).padStart(2,'0')}</b><span>{item.title || `Capítulo ${item.position}`}</span><small>{Number(item.word_count || 0).toLocaleString('pt-BR')} p.</small></button>)}</aside><article className="beta-reader-paper"><div><p className="eyebrow">Capítulo {chapter?.position}</p><h1>{chapter?.title || 'Sem título'}</h1><section dangerouslySetInnerHTML={{ __html: sanitizeStoryHtml(chapter?.content_html || '<p></p>') }} /></div></article><aside className="beta-feedback-panel"><p className="eyebrow">Feedback privado</p><h2>Deixe comentários para o autor.</h2><label>Trecho de referência<input value={anchor} onChange={(e) => setAnchor(e.target.value)} placeholder="Opcional: copie uma frase" /></label><label>Seu comentário<textarea rows={8} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="O que funcionou? Onde ficou confuso? Alguma ideia?" /></label><button className="primary-button" type="button" disabled={busy||!feedback.trim()} onClick={() => void sendFeedback()}>Enviar feedback</button>{notice ? <p className="beta-notice">{notice}</p> : null}</aside></div>
  </main>
}
