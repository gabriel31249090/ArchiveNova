'use client'
import {useEffect,useState} from 'react'
import Link from 'next/link'
import {NovaHeader} from '@/components/shared/nova-header'

const readable:Record<string,string>={none:'Nenhuma solicitação ativa.',requested:'Solicitação registrada, aguardando análise.',canceled:'Solicitação cancelada.',in_review:'Solicitação em análise. Consulte o canal de privacidade para prosseguir.',unavailable:'Não foi possível consultar a solicitação. Tente novamente mais tarde.',unauthorized:'Entre na sua conta para consultar a solicitação.',loading:'Consultando sua conta…'}
export function PrivacyRequest(){
 const [state,setState]=useState('loading'),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false)
 useEffect(()=>{const controller=new AbortController();fetch('/api/nova-account-request',{credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(async r=>{const b=await r.json();if(!controller.signal.aborted)setState(r.status===401?'unauthorized':r.ok&&Object.hasOwn(readable,b.state)?b.state:'unavailable')}).catch(()=>{if(!controller.signal.aborted)setState('unavailable')});return()=>controller.abort()},[])
 async function send(action:'request'|'cancel'){
  if(busy||!confirmed)return
  if(action==='request'&&!['none','canceled'].includes(state)||action==='cancel'&&state!=='requested')return
  setBusy(true)
  try{const r=await fetch('/api/nova-account-request',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,confirmed:true})});const b=await r.json();setState(r.status===401?'unauthorized':r.ok&&Object.hasOwn(readable,b.state)?b.state:'unavailable')}
  catch{setState('unavailable')}finally{setBusy(false);setConfirmed(false)}
 }
 const action=state==='requested'?'cancel':['none','canceled'].includes(state)?'request':null
 return <><NovaHeader title="Privacidade"/><main className="settings-page"><section className="settings-head"><div><p className="eyebrow">Nova Legal</p><h1>Seus dados e sua conta</h1><p>Controle suas solicitações sem perder o acesso às suas obras durante a análise.</p></div><Link href="/settings/profile" className="secondary-button">Voltar ao perfil</Link></section>
 <section className="settings-card"><h2>Solicitar exclusão da conta</h2><p>Registrar uma solicitação não apaga a conta, não encerra sua sessão e não remove suas histórias. A equipe precisa confirmar a identidade, as obras e os dados que devem ser apagados e eventuais obrigações legais antes de concluir a exclusão.</p><p>Antes de pedir a exclusão, você pode exportar suas obras pelo <Link href="/dashboard">painel de criação</Link>. O exportador de obras não inclui todos os seus dados pessoais.</p><p role="status" aria-live="polite">{readable[state]||readable.unavailable}</p>
 {state==='unauthorized'&&<Link className="primary-button" href="/explore?auth=login&return=/settings/privacy">Entrar</Link>}
 {action&&<><label style={{display:'flex',alignItems:'flex-start',gap:10,marginBlock:16}}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/>{action==='request'?'Entendo que estou apenas solicitando uma análise de exclusão.':'Confirmo o cancelamento desta solicitação.'}</label><button type="button" className="secondary-button" disabled={!confirmed||busy} onClick={()=>void send(action)}>{busy?'Aguarde…':action==='request'?'Enviar solicitação':'Cancelar solicitação'}</button></>}
 </section></main></>
}
