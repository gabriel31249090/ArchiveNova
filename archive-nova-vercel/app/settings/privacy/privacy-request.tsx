'use client'
import {useEffect,useMemo,useRef,useState} from 'react'
import Link from 'next/link'
import {createClient} from '@/lib/supabase/client'
import {usePrivateViewer,type PrivateViewer} from '@/hooks/use-private-viewer'
import {NovaHeader} from '@/components/shared/nova-header'

const readable:Record<string,string>={none:'Nenhuma solicitação ativa.',requested:'Solicitação registrada, aguardando análise.',canceled:'Solicitação cancelada.',in_review:'Solicitação em análise. Consulte o canal de privacidade para prosseguir.',unavailable:'Não foi possível consultar a solicitação. Tente novamente mais tarde.',unauthorized:'Entre na sua conta para consultar a solicitação.',loading:'Consultando sua conta…'}
export function PrivacyRequest(){
 const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
 const client=useMemo(()=>configured?createClient():null,[configured])
 const {ready,viewer}=usePrivateViewer(client,'account-privacy')
 if(!ready)return <PrivacyView state="loading"/>
 if(!viewer)return <PrivacyView state="unauthorized"/>
 return <PrivacySession key={viewer.epoch} viewer={viewer}/>
}
function PrivacySession({viewer}:{viewer:PrivateViewer}){
 const {authorize,isCurrent,id}=viewer
 const lock=useRef(false)
 const [state,setState]=useState('loading'),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false)
 useEffect(()=>{
  const controller=new AbortController(),valid=()=>isCurrent()&&!controller.signal.aborted
  void(async()=>{
   try{
    const token=await authorize();if(!valid())return
    if(!token){setState('unauthorized');return}
    const r=await fetch('/api/nova-account-request',{credentials:'same-origin',cache:'no-store',headers:{'X-Nova-Viewer':id},signal:controller.signal})
    const b=await r.json();if(valid())setState(r.status===401||r.status===409?'unauthorized':r.ok&&Object.hasOwn(readable,b.state)?b.state:'unavailable')
   }catch{if(valid())setState('unavailable')}
  })()
  return()=>controller.abort()
 },[authorize,id,isCurrent])
 async function send(action:'request'|'cancel'){
  if(lock.current||!confirmed||!isCurrent())return
  if(action==='request'&&!['none','canceled'].includes(state)||action==='cancel'&&state!=='requested')return
  lock.current=true;setBusy(true)
  try{
   const token=await authorize();if(!isCurrent())return
   if(!token){setState('unauthorized');return}
   const r=await fetch('/api/nova-account-request',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Nova-Viewer':id},body:JSON.stringify({action,confirmed:true})})
   const b=await r.json();if(isCurrent())setState(r.status===401||r.status===409?'unauthorized':r.ok&&Object.hasOwn(readable,b.state)?b.state:'unavailable')
  }catch{if(isCurrent())setState('unavailable')}finally{lock.current=false;if(isCurrent()){setBusy(false);setConfirmed(false)}}
 }
 return <PrivacyView state={state} confirmed={confirmed} busy={busy} setConfirmed={setConfirmed} send={send}/>
}
function PrivacyView({state,confirmed=false,busy=false,setConfirmed,send}:{state:string;confirmed?:boolean;busy?:boolean;setConfirmed?:(v:boolean)=>void;send?:(action:'request'|'cancel')=>Promise<void>}){
 const action=state==='requested'?'cancel':['none','canceled'].includes(state)?'request':null
 return <><NovaHeader title="Privacidade"/><main className="settings-page"><section className="settings-head"><div><p className="eyebrow">Nova Legal</p><h1>Seus dados e sua conta</h1><p>Controle suas solicitações sem perder o acesso às suas obras durante a análise.</p></div><Link href="/settings/profile" className="secondary-button">Voltar ao perfil</Link></section>
 <section className="settings-card"><h2>Solicitar exclusão da conta</h2><p>Registrar uma solicitação não apaga a conta, não encerra sua sessão e não remove suas histórias. A equipe precisa confirmar a identidade, as obras e os dados que devem ser apagados e eventuais obrigações legais antes de concluir a exclusão.</p><p>Antes de pedir a exclusão, você pode exportar suas obras pelo <Link href="/dashboard" style={{color:"var(--text)",textDecoration:"underline",textUnderlineOffset:3}}>painel de criação</Link>. O exportador de obras não inclui todos os seus dados pessoais.</p><p role="status" aria-live="polite">{readable[state]||readable.unavailable}</p>
 {state==='unauthorized'&&<Link className="primary-button" href="/explore?auth=login&return=/settings/privacy">Entrar</Link>}
 {action&&<><label style={{display:'flex',alignItems:'flex-start',gap:10,marginBlock:16}}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed?.(e.target.checked)} disabled={busy}/>{action==='request'?'Entendo que estou apenas solicitando uma análise de exclusão.':'Confirmo o cancelamento desta solicitação.'}</label><button type="button" className="secondary-button" disabled={!confirmed||busy} onClick={()=>void send?.(action)}>{busy?'Aguarde…':action==='request'?'Enviar solicitação':'Cancelar solicitação'}</button></>}
 </section></main></>
}
