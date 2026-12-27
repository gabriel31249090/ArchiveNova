'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'
import { useUiLocale } from '@/components/shared/ui-locale'
import { NovaHeader } from '@/components/shared/nova-header'

type Chapter={id:string;work_id:string;chapter_number:number;title:string|null;status:string;scheduled_for?:string|null;published_at?:string|null}

export function ScheduleManager({workId}:{workId:string}){
  const {locale}=useUiLocale()
  const l=(pt:string,en:string)=>locale==='en'?en:pt
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'work-schedule:'+workId)
  if(!ready)return <><NovaHeader title={l("Agendamento","Scheduling")}/><main className="schedule-page"><h1>{l("Carregando sessão…","Loading session…")}</h1></main></>
  if(!viewer||!supabase)return <><NovaHeader title={l("Agendamento","Scheduling")}/><main className="schedule-page"><h1>{l("Entre para acessar o agendamento.","Sign in to access scheduling.")}</h1><Link className="primary-button" href={'/explore?auth=login&return='+encodeURIComponent('/works/'+workId+'/schedule')}>{l("Entrar","Sign in")}</Link></main></>
  return <ScheduleSession key={viewer.epoch+':'+workId} workId={workId} supabase={supabase} viewer={viewer}/>
}
function localDateMin(date:Date){const local=new Date(date.getTime()-date.getTimezoneOffset()*60000);return local.toISOString().slice(0,16)}
function parseLocalDate(value:string){
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null
  const date=new Date(value)
  return Number.isFinite(date.getTime())&&localDateMin(date)===value?date:null
}
function ScheduleSession({workId,supabase,viewer}:{workId:string;supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {locale}=useUiLocale()
  const l=(pt:string,en:string)=>locale==='en'?en:pt
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone
  const format=(date:Date)=>new Intl.DateTimeFormat(locale,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(date)
  const {authorize,isCurrent,id}=viewer,rpc=usePrivateRpc(supabase,viewer)
  const [chapters,setChapters]=useState<Chapter[]>([])
  const [dateById,setDateById]=useState<Record<string,string>>({})
  const [loading,setLoading]=useState(true)
  const [failure,setFailure]=useState<''|'session'|'access'|'load'>('')
  const [message,setMessage]=useState<{chapterId:string;kind:'invalid'|'failed'|'scheduled'}|null>(null)
  const [busy,setBusy]=useState(false)
  const generation=useRef(0),lock=useRef(false)
  const load=useCallback(async()=>{
    const n=++generation.current,valid=()=>isCurrent()&&n===generation.current
    setLoading(true);setFailure('')
    const fail=(text:'session'|'access'|'load')=>{if(valid()){setChapters([]);setFailure(text);setLoading(false)}}
    const token=await authorize();if(!valid())return
    if(!token){fail('session');return}
    const work=await supabase.from('public_work_cards').select('id,creator_id').eq('id',workId).setHeader('Authorization','Bearer '+token).maybeSingle()
    if(!valid())return
    if(work.error){fail('load');return}
    if(work.data?.id!==workId||work.data?.creator_id!==id){fail('access');return}
    const {data,error}=await supabase.from('chapters').select('id,work_id,chapter_number,title,status,scheduled_for,published_at').eq('work_id',workId).order('chapter_number').setHeader('Authorization','Bearer '+token)
    if(!valid())return
    if(error){fail('load');return}
    setFailure('');setChapters(((data||[]) as Chapter[]).filter(ch=>ch.work_id===workId));setLoading(false)
  },[supabase,workId,id,authorize,isCurrent])
  useEffect(()=>{void load();return()=>{generation.current++}},[load])
  async function schedule(chapter:Chapter){
    if(!isCurrent()||lock.current||chapter.work_id!==workId)return
    const value=dateById[chapter.id]||'',date=parseLocalDate(value)
    if(!date||date.getTime()<=Date.now()){setMessage({chapterId:chapter.id,kind:'invalid'});return}
    const iso=date.toISOString()
    lock.current=true;setBusy(true);setMessage(null)
    try{
      const {error}=await rpc('schedule_chapter',{target_chapter:chapter.id,publish_at:iso})
      if(!isCurrent())return
      if(error){setMessage({chapterId:chapter.id,kind:'failed'});return}
      setMessage({chapterId:chapter.id,kind:'scheduled'});setDateById(cur=>cur[chapter.id]===value?{...cur,[chapter.id]:''}:cur);await load()
    }finally{lock.current=false;if(isCurrent())setBusy(false)}
  }
  const failureText={session:l('Não foi possível confirmar sua sessão.','Could not confirm your session.'),access:l('Somente o autor pode agendar capítulos desta obra.','Only the author can schedule this work’s chapters.'),load:l('Não foi possível carregar os capítulos.','Could not load chapters.')}
  const statuses:Record<string,string>={DRAFT:l('Rascunho','Draft'),PUBLISHED:l('Publicado','Published'),SCHEDULED:l('Agendado','Scheduled')}
  const messages={invalid:l('Escolha uma data e horário válidos no futuro.','Choose a valid future date and time.'),failed:l('Não foi possível agendar este capítulo.','Could not schedule this chapter.'),scheduled:l('Publicação agendada.','Publication scheduled.')}
  return <><NovaHeader title={l('Agendamento','Scheduling')}/><main className="schedule-page schedule-reference-polish"><header><div><p className="eyebrow">{l('Publicação automática','Automatic publishing')}</p><h1>{l('Agendar capítulos','Schedule chapters')}</h1><p>{l('Capítulos agendados são publicados automaticamente quando o horário chegar.','Scheduled chapters are published automatically when their time arrives.')}</p></div><Link className="secondary-button" href={'/works/'+workId+'/manage'}>{l('Gerenciar obra','Manage work')}</Link></header>
    <aside className="schedule-zone"><div><strong>{l('Fuso horário do dispositivo','Device time zone')}: {zone}</strong><p>{l('Selecione o horário local. Confira a data e o fuso na prévia antes de agendar.','Select your local time. Check the date and time zone in the preview before scheduling.')}</p></div>{!loading&&!failure?<button className="secondary-button" disabled={busy} onClick={()=>{setMessage(null);void load()}}>{l('Atualizar capítulos','Refresh chapters')}</button>:null}</aside>
    {failure?<section className="schedule-state" role="alert"><h2>{failureText[failure]}</h2><button className="secondary-button" onClick={()=>void load()}>{l('Tentar novamente','Try again')}</button></section>:loading?<div className="studio-loading" role="status"><span/><h2>{l('Carregando…','Loading chapters…')}</h2></div>:!chapters.length?<section className="schedule-state"><h2>{l('Nenhum capítulo para agendar','No chapters to schedule')}</h2><p>{l('Adicione capítulos ao gerenciador da obra para agendar a publicação.','Add chapters in work management to schedule publication.')}</p></section>:<section className="schedule-list" aria-label={l('Capítulos','Chapters')}>
      {chapters.map(ch=>{const value=dateById[ch.id]||'',preview=parseLocalDate(value),scheduled=ch.scheduled_for?new Date(ch.scheduled_for):null,label=l('Data e horário do capítulo ','Chapter date and time ')+ch.chapter_number
        return <article key={ch.id}><div className="schedule-chapter-copy"><strong>{String(ch.chapter_number).padStart(2,'0')} · {ch.title||l('Sem título','Untitled')}</strong><span className={'schedule-status '+ch.status.toLowerCase()}>{statuses[ch.status]||ch.status}</span>{scheduled&&Number.isFinite(scheduled.getTime())?<small>{l('Agendado para','Scheduled for')} <time dateTime={scheduled.toISOString()}>{format(scheduled)}</time></small>:null}</div>
        <div className="schedule-controls"><label htmlFor={'schedule-'+ch.id}>{label}</label><input id={'schedule-'+ch.id} type="datetime-local" aria-label={label} aria-describedby={'schedule-preview-'+ch.id} min={localDateMin(new Date(Date.now()+60000))} value={value} onChange={e=>{const next=e.target.value;setDateById(cur=>({...cur,[ch.id]:next}));setMessage(cur=>cur?.chapterId===ch.id?null:cur)}}/><button className="primary-button" disabled={busy} onClick={()=>void schedule(ch)}>{l('Agendar','Schedule')}</button>
        <p className="schedule-preview" id={'schedule-preview-'+ch.id}>{preview?<>{l('Prévia','Preview')}: <time dateTime={preview.toISOString()}>{format(preview)}</time></>:value?l('Horário local inválido.','Invalid local time.'):l('Escolha uma data e horário.','Choose a date and time.')}</p>
        {message?.chapterId===ch.id?<p className="schedule-result" role={message.kind==='scheduled'?'status':'alert'}>{messages[message.kind]}</p>:null}</div></article>})}</section>}
    {message?.kind==='scheduled'&&(loading||failure||!chapters.some(ch=>ch.id===message.chapterId))?<div className="reader-page-toast" role="status">{messages.scheduled}</div>:null}
    </main></>
}
