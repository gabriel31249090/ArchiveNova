'use client'

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,type PrivateViewer} from '@/hooks/use-private-viewer'
import { NovaHeader } from '@/components/shared/nova-header'
import type { SupportProfile } from '@/lib/types'

const EMPTY: SupportProfile = { enabled: false, message: '', pix_key: '', pix_receiver_name: '', pix_city: '', paypal_url: '', ko_fi_url: '', mercado_pago_url: '', other_label: '', other_url: '' }

type SupportKey = keyof SupportProfile

function SupportFields({ values, onChange, project = false }: { values: SupportProfile; onChange: <K extends SupportKey>(key: K, value: SupportProfile[K]) => void; project?: boolean }) {
  return <>
    <label className="support-enable"><input type="checkbox" checked={values.enabled} onChange={(event) => onChange('enabled', event.target.checked)} /><span><strong>{project ? 'Ativar apoio ao Archive Nova' : 'Ativar apoio no meu perfil'}</strong><small>{project ? 'Exibe as opções de contribuição na página /support.' : 'Exibe o botão Apoiar para leitores.'}</small></span></label>
    <label>Mensagem para leitores<textarea rows={4} value={values.message || ''} onChange={(event) => onChange('message', event.target.value)} maxLength={2000} placeholder={project ? 'Ex.: Ajude a manter o Archive Nova independente…' : 'Ex.: Se você gosta das minhas histórias e quiser apoiar…'} /></label>
    <div className="support-settings-section"><header><span>PIX</span><small>O QR Code e o PIX Copia e Cola são gerados automaticamente.</small></header><label>Chave PIX<input value={values.pix_key || ''} onChange={(event) => onChange('pix_key', event.target.value)} maxLength={180} placeholder="E-mail, telefone, CPF/CNPJ ou chave aleatória" /></label><div className="two-columns"><label>Nome do recebedor<input value={values.pix_receiver_name || ''} onChange={(event) => onChange('pix_receiver_name', event.target.value)} maxLength={25} placeholder="NOME DO RECEBEDOR" /></label><label>Cidade<input value={values.pix_city || ''} onChange={(event) => onChange('pix_city', event.target.value)} maxLength={15} placeholder="CUIABA" /></label></div><p className="settings-hint">Nome e cidade são usados no padrão BR Code do PIX. O Archive Nova não processa o pagamento.</p></div>
    <div className="support-settings-section"><header><span>Outros métodos</span><small>Use apenas URLs oficiais da conta de recebimento.</small></header><label>PayPal<input type="url" value={values.paypal_url || ''} onChange={(event) => onChange('paypal_url', event.target.value)} placeholder="https://paypal.me/…" /></label><label>Ko-fi<input type="url" value={values.ko_fi_url || ''} onChange={(event) => onChange('ko_fi_url', event.target.value)} placeholder="https://ko-fi.com/…" /></label><label>Mercado Pago<input type="url" value={values.mercado_pago_url || ''} onChange={(event) => onChange('mercado_pago_url', event.target.value)} placeholder="https://link.mercadopago.com.br/…" /></label><div className="two-columns"><label>Nome de outro método<input value={values.other_label || ''} onChange={(event) => onChange('other_label', event.target.value)} maxLength={50} placeholder="Buy Me a Coffee" /></label><label>Link<input type="url" value={values.other_url || ''} onChange={(event) => onChange('other_url', event.target.value)} placeholder="https://…" /></label></div></div>
  </>
}

export function SupportSettings() {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const {ready,viewer}=usePrivateViewer(supabase,'support-settings')
  if(!ready)return <><NovaHeader title="Apoio"/><main className="settings-page"><div className="community-loading"><h1>Carregando sessão…</h1></div></main></>
  if(!viewer||!supabase)return <><NovaHeader title="Apoio"/><main className="settings-page"><section className="settings-card"><h1>Entre para acessar suas opções de apoio.</h1><Link className="primary-button" href="/explore?auth=login&return=/settings/support">Entrar</Link></section></main></>
  return <SupportSession key={viewer.epoch} supabase={supabase} viewer={viewer}/>
}
function SupportSession({supabase,viewer}:{supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {id:userId,authorize,isCurrent}=viewer
  const [username, setUsername] = useState('')
  const [role, setRole] = useState('USER')
  const [values, setValues] = useState<SupportProfile>(EMPTY)
  const [projectValues, setProjectValues] = useState<SupportProfile>(EMPTY)
  const [message, setMessage] = useState('')
  const [projectMessage, setProjectMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [failure,setFailure]=useState(false),[busy,setBusy]=useState(false)
  const lock=useRef(false),roleEpoch=useRef(0)
  const isAdmin = role === 'ADMIN'

  useEffect(() => {
    let live=true,initialized=false
    const valid=()=>live&&isCurrent()
    const fail=()=>{if(valid()){setFailure(true);setRole('USER');setValues(EMPTY);setProjectValues(EMPTY);setLoading(false)}}
    const refreshRole=async()=>{
      const generation=++roleEpoch.current,token=await authorize()
      if(!valid()||generation!==roleEpoch.current)return null
      if(!token){fail();return null}
      const profile=await supabase.from('profiles').select('id,username,role,status').eq('id',userId).setHeader('Authorization','Bearer '+token).maybeSingle()
      if(!valid()||generation!==roleEpoch.current)return null
      if(profile.error||profile.data?.id!==userId||profile.data?.status!=='ACTIVE'){fail();return null}
      const nextRole=String(profile.data.role||'USER')
      setUsername(String(profile.data.username||''))
      // Only initial load can enable the privileged editor after its config is loaded.
      // Focus refresh can revoke access without discarding a verified admin's unsaved changes.
      if(nextRole!=='ADMIN'){setRole(nextRole);setProjectValues(EMPTY)}
      return {token,nextRole,generation}
    }
    void(async()=>{
      const initial=await refreshRole();if(!initial||!valid())return
      const result=await supabase.from('creator_support_profiles').select('*').eq('user_id',userId).setHeader('Authorization','Bearer '+initial.token).maybeSingle()
      if(!valid())return
      if(result.error||result.data&&result.data.user_id!==userId){fail();return}
      if(result.data)setValues(result.data as SupportProfile)
      if(initial.nextRole==='ADMIN'){
        const project=await supabase.from('project_support_config').select('*').eq('id',1).setHeader('Authorization','Bearer '+initial.token).maybeSingle()
        if(!valid())return
        if(initial.generation===roleEpoch.current){
          if(project.error){setRole('USER');setProjectValues(EMPTY)}
          else {if(project.data)setProjectValues(project.data as SupportProfile);setRole('ADMIN')}
        }
      }
      initialized=true;setLoading(false)
    })()
    const focus=()=>{if(initialized)void refreshRole()}
    window.addEventListener('focus',focus)
    return()=>{live=false;window.removeEventListener('focus',focus)}
  }, [supabase,userId,authorize,isCurrent])

  function field<K extends SupportKey>(key: K, value: SupportProfile[K]) { setValues((current) => ({ ...current, [key]: value })) }
  function projectField<K extends SupportKey>(key: K, value: SupportProfile[K]) { setProjectValues((current) => ({ ...current, [key]: value })) }

  async function saveCreator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if(!isCurrent()||lock.current||failure)return
    const snapshot={...values}
    lock.current=true;setBusy(true);setMessage('Salvando…')
    try{
      const token=await authorize();if(!isCurrent())return
      if(!token){setMessage('Não foi possível confirmar sua sessão.');return}
      const {error}=await supabase.from('creator_support_profiles').upsert({...snapshot,user_id:userId}).setHeader('Authorization','Bearer '+token)
      if(isCurrent())setMessage(error?'Não foi possível salvar.':'Configurações de apoio salvas.')
    }finally{lock.current=false;if(isCurrent())setBusy(false)}
  }

  async function saveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if(!isCurrent()||!isAdmin||lock.current||failure)return
    const snapshot={...projectValues}
    lock.current=true;setBusy(true);setProjectMessage('Salvando…')
    try{
      const token=await authorize();if(!isCurrent())return
      if(!token){setRole('USER');setProjectValues(EMPTY);return}
      const profile=await supabase.from('profiles').select('id,role,status').eq('id',userId).setHeader('Authorization','Bearer '+token).maybeSingle()
      if(!isCurrent())return
      if(profile.error||profile.data?.id!==userId||profile.data?.role!=='ADMIN'||profile.data?.status!=='ACTIVE'){setRole('USER');setProjectValues(EMPTY);return}
      const {error}=await supabase.from('project_support_config').upsert({...snapshot,id:1}).setHeader('Authorization','Bearer '+token)
      if(isCurrent())setProjectMessage(error?'Não foi possível salvar o apoio ao projeto.':'Apoio ao Archive Nova atualizado.')
    }finally{lock.current=false;if(isCurrent())setBusy(false)}
  }

  if (loading) return <><NovaHeader title="Apoio" /><main className="settings-page"><div className="community-loading"><span /><p>Carregando…</p></div></main></>

  if(failure)return <><NovaHeader title="Apoio"/><main className="settings-page"><section className="settings-card"><h1>Não foi possível carregar suas configurações.</h1><Link className="secondary-button" href="/dashboard">Voltar ao Studio</Link></section></main></>
  return <><NovaHeader title="Apoio" /><main className="settings-page"><section className="settings-head"><div><p className="eyebrow">Monetização direta</p><h1>Apoio dos leitores</h1><p>PIX e links externos, sem o Archive Nova intermediar ou reter pagamentos.</p></div><div className="support-settings-head-actions">{username ? <Link className="secondary-button" href={`/support/${encodeURIComponent(username)}`}>Minha página</Link> : null}<Link className="secondary-button" href="/support">Apoiar projeto</Link></div></section>

    <form className="support-settings-card" onSubmit={saveCreator}><div className="support-settings-title"><div><p className="eyebrow">Escritor</p><h2>Meu apoio</h2></div><span>Visível no seu perfil</span></div><SupportFields values={values} onChange={field} /><footer><span>{message}</span><button className="primary-button" disabled={busy}>Salvar meu apoio</button></footer></form>

    {isAdmin ? <form className="support-settings-card project-support-admin" onSubmit={saveProject}><div className="support-settings-title"><div><p className="eyebrow">Administração</p><h2>Apoio ao projeto</h2></div><Link href="/support">Visualizar /support →</Link></div><SupportFields values={projectValues} onChange={projectField} project /><footer><span>{projectMessage}</span><button className="primary-button" disabled={busy}>Salvar apoio do projeto</button></footer></form> : null}
  </main></>
}
