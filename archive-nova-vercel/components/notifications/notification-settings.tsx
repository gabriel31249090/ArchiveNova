'use client'
import Link from 'next/link'
import { useEffect,useMemo,useRef,useState } from 'react'
import {createClient,getVerifiedBrowserUser} from '@/lib/supabase/client'
import { useUiLocale } from '@/components/shared/ui-locale'
import { NovaHeader } from '@/components/shared/nova-header'
type Prefs={kudos:boolean;comments:boolean;replies:boolean;follows:boolean;chapters:boolean;collaborations:boolean;moderation:boolean;email_digest:'OFF'|'DAILY'|'WEEKLY'}
const defaults:Prefs={kudos:true,comments:true,replies:true,follows:true,chapters:true,collaborations:true,moderation:true,email_digest:'OFF'}
const choices=['kudos','comments','replies','follows','chapters','collaborations','moderation'] as const
function parsePrefs(value:unknown):Prefs{
 const result={...defaults}
 if(!value||typeof value!=='object')return result
 const input=value as Record<string,unknown>
 for(const key of choices)if(typeof input[key]==='boolean')result[key]=input[key] as boolean
 if(input.email_digest==='OFF'||input.email_digest==='DAILY'||input.email_digest==='WEEKLY')result.email_digest=input.email_digest
 return result
}
export function NotificationSettings(){
 const {t,translateKnownMessage}=useUiLocale()
 const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
 const supabase=useMemo(()=>configured?createClient():null,[configured])
 const [prefs,setPrefs]=useState<Prefs>(defaults),[loading,setLoading]=useState(true),[actor,setActor]=useState<string|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[ready,setReady]=useState(false),[revision,setRevision]=useState(0)
 const identity=useRef<string|null|undefined>(undefined),generation=useRef(0),request=useRef<AbortController|null>(null)
 useEffect(()=>{
  if(!supabase){setLoading(false);return}
  let active=true,authEpoch=0
  const receive=(id:string|null)=>{
   if(!active||id===identity.current)return
   identity.current=id;++generation.current;request.current?.abort()
   setActor(id);setPrefs({...defaults});setReady(false);setBusy(false);setMessage('');setLoading(Boolean(id))
  }
  const first=++authEpoch
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(event!=='INITIAL_SESSION'){++authEpoch;receive(session?.user.id||null)}})
  void getVerifiedBrowserUser(supabase).then(({data})=>{if(first===authEpoch)receive(data.user?.id||null)}).catch(()=>{if(first===authEpoch)receive(null)})
  return()=>{active=false;++authEpoch;++generation.current;identity.current=undefined;request.current?.abort();subscription.unsubscribe()}
 },[supabase])
 useEffect(()=>{
  if(!supabase||!actor||identity.current!==actor)return
  const epoch=generation.current,controller=new AbortController();request.current=controller
  setLoading(true);setReady(false)
  const current=()=>!controller.signal.aborted&&generation.current===epoch&&identity.current===actor
  void Promise.resolve(supabase.from('notification_preferences').select('kudos,comments,replies,follows,chapters,collaborations,moderation,email_digest').eq('user_id',actor).abortSignal(controller.signal).maybeSingle()).then(({data,error})=>{
   if(!current())return
   if(error){setMessage('Não foi possível consultar as preferências.');return}
   setPrefs(parsePrefs(data));setReady(true);setMessage('')
  }).catch(()=>{if(current())setMessage('Não foi possível consultar as preferências.')}).finally(()=>{if(current())setLoading(false)})
  return()=>controller.abort()
 },[supabase,actor,revision])
 async function save(){
  if(!supabase||!actor||identity.current!==actor||!ready||busy)return
  const epoch=generation.current,id=actor,snapshot=parsePrefs(prefs)
  const current=()=>generation.current===epoch&&identity.current===id
  setBusy(true);setMessage('')
  try{
   const checked=(await getVerifiedBrowserUser(supabase)).data.user?.id
   if(checked!==id||!current())return
   const {error}=await supabase.from('notification_preferences').upsert({user_id:id,...snapshot,updated_at:new Date().toISOString()})
   if(current())setMessage(error?'Não foi possível salvar as preferências.':'Preferências salvas.')
  }catch{if(current())setMessage('Não foi possível salvar as preferências.')}
  finally{if(current())setBusy(false)}
 }
 if(loading)return <><NovaHeader title={t("Notificações")}/><main className="notification-settings-page"><div className="studio-loading"><span/><h1>{t("Carregando…")}</h1></div></main></>
 if(!actor)return <><NovaHeader title={t("Notificações")}/><main className="notification-settings-page"><div className="studio-gate"><span>✦</span><h1>{t("Entre para editar suas notificações.")}</h1><Link className="primary-button" href="/explore?auth=login&return=%2Fsettings%2Fnotifications">{t("Entrar")}</Link></div></main></>
 if(!ready)return <><NovaHeader title={t("Notificações")}/><main className="notification-settings-page"><div className="studio-gate"><h1>{t("Preferências indisponíveis")}</h1><p role="status">{translateKnownMessage(message)}</p><button className="primary-button" onClick={()=>setRevision(v=>v+1)}>{t("Tentar novamente")}</button></div></main></>
 const toggles=[['kudos','Kudos','Quando alguém deixar kudos nas suas obras.'],['comments','Comentários','Novos comentários nas suas histórias.'],['replies','Respostas','Respostas às suas conversas.'],['follows','Seguidores','Novos seguidores no perfil.'],['chapters','Novos capítulos','Atualizações de obras que você acompanha.'],['collaborations','Colaboração','Convites, revisões e contribuições.'],['moderation','Moderação','Atualizações sobre denúncias e ações da equipe.']] as const
 return <><NovaHeader title={t("Notificações")}/><main className="notification-settings-page"><header><p className="eyebrow">{t("Preferências")}</p><h1>{t("Suas notificações")}</h1><Link prefetch={false} className="secondary-button notification-settings-back" href="/notifications">{t("Voltar às notificações")}</Link><p>{t("Escolha quais avisos deseja receber.")}</p></header><section aria-label={t("Tipos de notificação")}>{toggles.map(([key,title,desc])=><label key={key}><span><strong>{translateKnownMessage(title)}</strong><small>{translateKnownMessage(desc)}</small></span><input type="checkbox" disabled={busy} checked={prefs[key]} onChange={e=>setPrefs(cur=>({...cur,[key]:e.target.checked}))}/></label>)}<label><span><strong>{t("Resumo por e-mail")}</strong><small>{t("Preferência guardada; envio ainda não ativado.")}</small></span><select disabled={busy} value={prefs.email_digest} onChange={e=>setPrefs(cur=>({...cur,email_digest:e.target.value as Prefs['email_digest']}))}><option value="OFF">{t("Desativado")}</option><option value="DAILY">{t("Diário")}</option><option value="WEEKLY">{t("Semanal")}</option></select></label></section><button className="primary-button" disabled={busy} onClick={()=>void save()}>{t("Salvar preferências")}</button>{message?<div className="reader-page-toast" role="status">{translateKnownMessage(message)}</div>:null}</main></>
}
