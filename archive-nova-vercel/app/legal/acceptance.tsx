'use client'

import { useEffect, useState } from 'react'

// Do not set approvedVersion until the immutable, reviewed document for that exact version is rendered above.
export function LegalAcceptance({approvedVersion}: {approvedVersion: string | null}) {
  const [state,setState]=useState('loading')
  const [checked,setChecked]=useState(false)
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    if(!approvedVersion)return
    const controller=new AbortController()
    setState('loading');setChecked(false)
    fetch('/api/nova-legal',{cache:'no-store',signal:controller.signal,credentials:'same-origin'})
      .then(async r=>({status:r.status,body:await r.json()}))
      .then(({status,body})=>{if(!controller.signal.aborted)setState(status===401?'unauthorized':status===200 && body.version===approvedVersion && ['required','accepted'].includes(body.state)?body.state:'unavailable')})
      .catch(()=>{if(!controller.signal.aborted)setState('unavailable')})
    return ()=>controller.abort()
  },[approvedVersion])
  async function accept(){
    if(!approvedVersion||!checked||busy||state!=='required')return
    setBusy(true)
    try{
      const r=await fetch('/api/nova-legal',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({acceptedTerms:true,termsVersion:approvedVersion})})
      const body=await r.json()
      if(r.ok&&body.state==='accepted'&&body.version===approvedVersion){setState('accepted');setChecked(false)}
      else if(r.status===409){setState('changed');setChecked(false)}
      else setState('unavailable')
    }catch{setState('unavailable')}finally{setBusy(false)}
  }
  return <section className="trust-section nova-legal-card" aria-labelledby="nova-legal-acceptance-title">
    <h2 id="nova-legal-acceptance-title">Aceite dos termos</h2>
    {!approvedVersion?<p role="status">Prévia da interface · nenhum aceite será registrado nesta minuta.</p>:<p>Versão dos termos: <strong>{approvedVersion}</strong></p>}
    {approvedVersion && state==='accepted'?<p role="status">Você já aceitou esta versão.</p>:
      <><label className="nova-legal-checkbox"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)} disabled={!approvedVersion||state!=='required'||busy}/><span>Li os termos de uso desta versão e concordo com eles. Estou ciente da política de privacidade.</span></label>
      <button type="button" className="primary-button" disabled={!approvedVersion||!checked||busy||state!=='required'} onClick={accept}>{busy?'Registrando…':'Registrar aceite'}</button>
      {approvedVersion&&state!=='required'&&<p role="status">{state==='loading'?'Verificando sua conta…':state==='unauthorized'?'Entre na sua conta para registrar o aceite.':state==='changed'?'Os termos mudaram. Recarregue para consultar a versão atual.':'Não foi possível verificar o aceite. Tente novamente mais tarde.'}</p>}
      </>}
  </section>
}
