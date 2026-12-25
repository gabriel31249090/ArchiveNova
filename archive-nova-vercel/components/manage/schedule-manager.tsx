'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'
import { NovaHeader } from '@/components/shared/nova-header'

type Chapter={id:string;work_id:string;chapter_number:number;title:string|null;status:string;scheduled_for?:string|null;published_at?:string|null}

export function ScheduleManager({workId}:{workId:string}){
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'work-schedule:'+workId)
  if(!ready)return <><NovaHeader title="Agendamento"/><main className="schedule-page"><h1>Carregando sessão…</h1></main></>
  if(!viewer||!supabase)return <><NovaHeader title="Agendamento"/><main className="schedule-page"><h1>Entre para acessar o agendamento.</h1><Link className="primary-button" href={'/explore?auth=login&return='+encodeURIComponent('/works/'+workId+'/schedule')}>Entrar</Link></main></>
  return <ScheduleSession key={viewer.epoch+':'+workId} workId={workId} supabase={supabase} viewer={viewer}/>
}
function localDateMin(date:Date){const local=new Date(date.getTime()-date.getTimezoneOffset()*60000);return local.toISOString().slice(0,16)}
function ScheduleSession({workId,supabase,viewer}:{workId:string;supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {authorize,isCurrent,id}=viewer,rpc=usePrivateRpc(supabase,viewer)
  const [chapters,setChapters]=useState<Chapter[]>([])
  const [dateById,setDateById]=useState<Record<string,string>>({})
  const [loading,setLoading]=useState(true)
  const [failure,setFailure]=useState('')
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const generation=useRef(0),lock=useRef(false)
  const load=useCallback(async()=>{
    const n=++generation.current,valid=()=>isCurrent()&&n===generation.current
    const fail=(text:string)=>{if(valid()){setChapters([]);setFailure(text);setLoading(false)}}
    const token=await authorize();if(!valid())return
    if(!token){fail('Não foi possível confirmar sua sessão.');return}
    const work=await supabase.from('public_work_cards').select('id,creator_id').eq('id',workId).setHeader('Authorization','Bearer '+token).maybeSingle()
    if(!valid())return
    if(work.error||work.data?.id!==workId||work.data?.creator_id!==id){fail('Somente o autor pode agendar capítulos desta obra.');return}
    const {data,error}=await supabase.from('chapters').select('id,work_id,chapter_number,title,status,scheduled_for,published_at').eq('work_id',workId).order('chapter_number').setHeader('Authorization','Bearer '+token)
    if(!valid())return
    if(error){fail('Não foi possível carregar os capítulos.');return}
    setFailure('');setChapters(((data||[]) as Chapter[]).filter(ch=>ch.work_id===workId));setLoading(false)
  },[supabase,workId,id,authorize,isCurrent])
  useEffect(()=>{void load();return()=>{generation.current++}},[load])
  async function schedule(chapter:Chapter){
    if(!isCurrent()||lock.current||chapter.work_id!==workId)return
    const value=dateById[chapter.id],date=new Date(value)
    if(!value||!Number.isFinite(date.getTime())||date.getTime()<=Date.now()){setMessage('Escolha uma data e horário no futuro.');return}
    const iso=date.toISOString()
    lock.current=true;setBusy(true)
    try{
      const {error}=await rpc('schedule_chapter',{target_chapter:chapter.id,publish_at:iso})
      if(!isCurrent())return
      if(error){setMessage('Não foi possível agendar este capítulo.');return}
      setMessage('Publicação agendada.');await load()
    }finally{lock.current=false;if(isCurrent())setBusy(false)}
  }
  return <><NovaHeader title="Agendamento"/><main className="schedule-page"><header><div><p className="eyebrow">Publicação automática</p><h1>Agendar capítulos</h1><p>Capítulos agendados são publicados automaticamente quando o horário chegar.</p></div><Link className="secondary-button" href={'/works/'+workId+'/manage'}>Gerenciar obra</Link></header>
  {failure?<section role="alert"><h2>{failure}</h2></section>:loading?<div className="studio-loading"><span/><h2>Carregando…</h2></div>:<section className="schedule-list">{chapters.map(ch=><article key={ch.id}><div><strong>{String(ch.chapter_number).padStart(2,'0')} · {ch.title||'Sem título'}</strong><span className={'schedule-status '+ch.status.toLowerCase()}>{ch.status}</span>{ch.scheduled_for?<small>Agendado para {new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeStyle:'short'}).format(new Date(ch.scheduled_for))}</small>:null}</div><div><input type="datetime-local" aria-label={'Data e horário do capítulo '+ch.chapter_number} min={localDateMin(new Date(Date.now()+60000))} value={dateById[ch.id]||''} onChange={e=>setDateById(cur=>({...cur,[ch.id]:e.target.value}))}/><button className="primary-button" disabled={busy} onClick={()=>void schedule(ch)}>Agendar</button></div></article>)}</section>}
  {message?<div className="reader-page-toast" role="status">{message}</div>:null}</main></>
}
