'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,usePrivateRpc,type PrivateViewer} from '@/hooks/use-private-viewer'
import { NovaHeader } from '@/components/shared/nova-header'
import { useNovaConfirm } from '@/components/ui/nova-confirm'

type Version={id:string;chapter_id:string;chapter_number:number;chapter_title:string;version_number:number;word_count:number;status:string;created_at:string}

export function VersionHistory({workId}:{workId:string}){
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'work-versions:'+workId)
  if(!ready)return <><NovaHeader title="Histórico de versões"/><main className="version-history-page"><h1>Carregando sessão…</h1></main></>
  if(!viewer||!supabase)return <><NovaHeader title="Histórico de versões"/><main className="version-history-page"><h1>Entre para acessar o histórico.</h1><Link className="primary-button" href={'/explore?auth=login&return='+encodeURIComponent('/works/'+workId+'/versions')}>Entrar</Link></main></>
  return <VersionSession key={viewer.epoch+':'+workId} workId={workId} supabase={supabase} viewer={viewer}/>
}
function VersionSession({workId,supabase,viewer}:{workId:string;supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {authorize,isCurrent,id}=viewer,rpc=usePrivateRpc(supabase,viewer)
  const {ask,dialog}=useNovaConfirm()
  const [items,setItems]=useState<Version[]>([])
  const [loading,setLoading]=useState(true)
  const [failure,setFailure]=useState('')
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const generation=useRef(0),lock=useRef(false)
  const load=useCallback(async()=>{
    const n=++generation.current,valid=()=>isCurrent()&&n===generation.current
    const fail=(text:string)=>{if(valid()){setItems([]);setFailure(text);setLoading(false)}}
    const token=await authorize();if(!valid())return
    if(!token){fail('Não foi possível confirmar sua sessão.');return}
    const work=await supabase.from('public_work_cards').select('id,creator_id').eq('id',workId).setHeader('Authorization','Bearer '+token).maybeSingle()
    if(!valid())return
    if(work.error||work.data?.id!==workId||work.data?.creator_id!==id){fail('Somente o autor pode acessar o histórico desta obra.');return}
    const {data,error}=await rpc('chapter_version_history',{target_work:workId})
    if(!valid())return
    if(error){fail('Não foi possível carregar o histórico.');return}
    setFailure('');setItems(Array.isArray(data)?data as Version[]:[]);setLoading(false)
  },[supabase,workId,id,authorize,isCurrent,rpc])
  useEffect(()=>{void load();return()=>{generation.current++}},[load])
  async function restore(version:Version){
    if(!isCurrent()||lock.current)return
    lock.current=true;setBusy(true)
    try{
      const ok=await ask({title:'Restaurar esta versão?',description:'A versão atual será preservada no histórico antes da restauração.',confirmLabel:'Restaurar versão'})
      if(!ok||!isCurrent())return
      const {error}=await rpc('restore_chapter_version',{target_version:version.id})
      if(!isCurrent())return
      if(error){setMessage('Não foi possível restaurar esta versão.');return}
      setMessage('Versão restaurada.');await load()
    }finally{lock.current=false;if(isCurrent())setBusy(false)}
  }
  const grouped=items.reduce<Record<string,Version[]>>((acc,item)=>{(acc[item.chapter_id]||=[]).push(item);return acc},{})
  return <><NovaHeader title="Histórico de versões"/><main className="version-history-page"><header><div><p className="eyebrow">Versionamento</p><h1>Histórico de capítulos</h1><p>Cada alteração relevante cria um snapshot recuperável.</p></div><Link className="secondary-button" href={'/works/'+workId+'/manage'}>Voltar ao gerenciamento</Link></header>
  {failure?<section role="alert"><h2>{failure}</h2></section>:loading?<div className="studio-loading"><span/><h2>Carregando versões…</h2></div>:Object.entries(grouped).map(([chapterId,list])=><section key={chapterId} className="version-chapter"><h2>Capítulo {list[0]?.chapter_number}: {list[0]?.chapter_title||'Sem título'}</h2><div>{list.map(v=><article key={v.id}><div><strong>v{v.version_number}</strong><span>{new Intl.DateTimeFormat('pt-BR',{dateStyle:'medium',timeStyle:'short'}).format(new Date(v.created_at))}</span></div><p>{v.word_count.toLocaleString('pt-BR')} palavras · {v.status}</p><button className="secondary-button" disabled={busy} onClick={()=>void restore(v)}>Restaurar</button></article>)}</div></section>)}
  {message?<div className="reader-page-toast" role="status">{message}</div>:null}{dialog}</main></>
}
