'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'
import { useUiLocale } from '@/components/shared/ui-locale'
import { NovaHeader } from '@/components/shared/nova-header'
import { useNovaConfirm } from '@/components/ui/nova-confirm'

type Version={id:string;chapter_id:string;chapter_number:number;chapter_title:string;version_number:number;word_count:number;status:string;created_at:string}

export function VersionHistory({workId}:{workId:string}){
  const {locale}=useUiLocale()
  const l=(pt:string,en:string)=>locale==='en'?en:pt
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'work-versions:'+workId)
  if(!ready)return <><NovaHeader title={l("Histórico de versões","Version history")}/><main className="version-history-page"><h1>{l("Carregando sessão…","Loading session…")}</h1></main></>
  if(!viewer||!supabase)return <><NovaHeader title={l("Histórico de versões","Version history")}/><main className="version-history-page"><h1>{l("Entre para acessar o histórico.","Sign in to access version history.")}</h1><Link className="primary-button" href={'/explore?auth=login&return='+encodeURIComponent('/works/'+workId+'/versions')}>{l("Entrar","Sign in")}</Link></main></>
  return <VersionSession key={viewer.epoch+':'+workId} workId={workId} supabase={supabase} viewer={viewer}/>
}
function VersionSession({workId,supabase,viewer}:{workId:string;supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {locale}=useUiLocale()
  const l=(pt:string,en:string)=>locale==='en'?en:pt
  const num=(value:number)=>value.toLocaleString(locale)
  const {authorize,isCurrent,id}=viewer,rpc=usePrivateRpc(supabase,viewer)
  const {ask,dialog}=useNovaConfirm()
  const [items,setItems]=useState<Version[]>([])
  const [loading,setLoading]=useState(true)
  const [failure,setFailure]=useState<''|'session'|'access'|'load'>('')
  const [message,setMessage]=useState<''|'failed'|'restored'>('')
  const [busy,setBusy]=useState(false)
  const generation=useRef(0),lock=useRef(false)
  const load=useCallback(async()=>{
    const n=++generation.current,valid=()=>isCurrent()&&n===generation.current
    setLoading(true);setFailure('')
    const fail=(text:'session'|'access'|'load')=>{if(valid()){setItems([]);setFailure(text);setLoading(false)}}
    const token=await authorize();if(!valid())return
    if(!token){fail('session');return}
    const work=await supabase.from('public_work_cards').select('id,creator_id').eq('id',workId).setHeader('Authorization','Bearer '+token).maybeSingle()
    if(!valid())return
    if(work.error){fail('load');return}
    if(work.data?.id!==workId||work.data?.creator_id!==id){fail('access');return}
    const {data,error}=await rpc('chapter_version_history',{target_work:workId})
    if(!valid())return
    if(error){fail('load');return}
    setFailure('');setItems(Array.isArray(data)?data as Version[]:[]);setLoading(false)
  },[supabase,workId,id,authorize,isCurrent,rpc])
  useEffect(()=>{void load();return()=>{generation.current++}},[load])
  async function restore(version:Version,trigger:HTMLButtonElement){
    if(!isCurrent()||lock.current)return
    lock.current=true;setBusy(true);setMessage('')
    try{
      const ok=await ask({title:l('Restaurar esta versão?','Restore this version?'),description:l('Capítulo '+num(version.chapter_number)+' · v'+num(version.version_number)+'. A versão atual será preservada no histórico antes da restauração.','Chapter '+num(version.chapter_number)+' · v'+num(version.version_number)+'. The current version will be preserved in history before restoring.'),confirmLabel:l('Restaurar versão','Restore version'),cancelLabel:l('Cancelar','Cancel')})
      if(!ok||!isCurrent())return
      const {error}=await rpc('restore_chapter_version',{target_version:version.id})
      if(!isCurrent())return
      if(error){setMessage('failed');return}
      setMessage('restored');await load()
    }finally{lock.current=false;if(isCurrent()){setBusy(false);requestAnimationFrame(()=>{if(isCurrent()&&trigger.isConnected)trigger.focus({preventScroll:true})})}}
  }
  const grouped=items.reduce<Record<string,Version[]>>((acc,item)=>{(acc[item.chapter_id]||=[]).push(item);return acc},{})
  const chapters=Object.entries(grouped)
  const statuses:Record<string,string>={DRAFT:l('Rascunho','Draft'),PUBLISHED:l('Publicado','Published'),SCHEDULED:l('Agendado','Scheduled')}
  const failureText={session:l('Não foi possível confirmar sua sessão.','Could not confirm your session.'),access:l('Somente o autor pode acessar o histórico desta obra.','Only the author can access this work’s history.'),load:l('Não foi possível carregar o histórico.','Could not load version history.')}
  return <><NovaHeader title={l('Histórico de versões','Version history')}/><main className="version-history-page version-reference-polish">
    <header><div><p className="eyebrow">{l('Versionamento','Version control')}</p><h1>{l('Histórico de capítulos','Chapter history')}</h1><p>{l('Cada alteração relevante cria um snapshot recuperável.','Significant edits create a recoverable snapshot.')}</p></div><Link className="secondary-button" href={'/works/'+workId+'/manage'}>{l('Voltar ao gerenciamento','Back to work management')}</Link></header>
    {failure?<section className="version-state" role="alert"><h2>{failureText[failure]}</h2><button className="secondary-button" onClick={()=>void load()}>{l('Tentar novamente','Try again')}</button></section>:loading?<div className="studio-loading" role="status"><span/><h2>{l('Carregando versões…','Loading versions…')}</h2></div>:<>
    <div className="version-overview"><div><strong>{num(chapters.length)}</strong><span>{l('Capítulos com histórico','Chapters with history')}</span></div><div><strong>{num(items.length)}</strong><span>{l('Versões guardadas','Saved versions')}</span></div><button className="secondary-button" disabled={busy} onClick={()=>{setMessage('');void load()}}>{l('Atualizar histórico','Refresh history')}</button></div>
    {!chapters.length?<section className="version-state"><h2>{l('Nenhuma versão guardada','No saved versions')}</h2><p>{l('As versões de seus capítulos aparecerão aqui quando houver histórico.','Your chapter versions will appear here when history is available.')}</p></section>:chapters.map(([chapterId,list])=><section key={chapterId} className="version-chapter"><h2>{l('Capítulo','Chapter')} {num(list[0].chapter_number)}: {list[0].chapter_title||l('Sem título','Untitled')}</h2><p className="version-count">{num(list.length)} {list.length===1?l('versão','version'):l('versões','versions')}</p><div>{list.map(v=><article key={v.id}><div><strong>v{num(v.version_number)}</strong><time dateTime={v.created_at}>{Number.isFinite(Date.parse(v.created_at))?new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(v.created_at)):l('Data indisponível','Date unavailable')}</time></div><p>{num(v.word_count)} {v.word_count===1?l('palavra','word'):l('palavras','words')} · {statuses[v.status]||v.status}</p><button className="secondary-button" disabled={busy} onClick={e=>void restore(v,e.currentTarget)}>{l('Restaurar','Restore')}</button></article>)}</div></section>)}
    </>}
    {message?<div className="reader-page-toast" role={message==='failed'?'alert':'status'}>{message==='failed'?l('Não foi possível restaurar esta versão.','Could not restore this version.'):l('Versão restaurada.','Version restored.')}</div>:null}{dialog}</main></>
}
