'use client'
import {useCallback,useEffect,useRef,useState} from 'react'
type State={revision:number;title:string|null;art:{id:string;alt:string}|null}
const endpoint='/api/nova-landing-art'
export function NovaLandingArtAdmin({isCurrent,verifyAdmin}:{isCurrent:()=>boolean;verifyAdmin:()=>Promise<boolean>}){
 const [state,setState]=useState<State|null>(null),[unavailable,setUnavailable]=useState(false),[file,setFile]=useState<File|null>(null),[alt,setAlt]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const pending=useRef(false)
 const load=useCallback(async()=>{
  try{
   const r=await fetch(endpoint,{cache:'no-store'})
   if(!isCurrent())return
   if(r.status===404){setUnavailable(true);return}
   if(!r.ok){setMessage('Não foi possível carregar a imagem da landing.');return}
   const next=await r.json() as State
   if(!isCurrent())return
   setState(next);setAlt(next.art?.alt||'');setFile(null);setConfirmed(false)
  }catch{if(isCurrent())setMessage('Não foi possível carregar a imagem da landing.')}
 },[isCurrent])
 useEffect(()=>{if(process.env.NEXT_PUBLIC_NOVA_LANDING_ART_ENABLED==='true')void load()},[load])
 if(process.env.NEXT_PUBLIC_NOVA_LANDING_ART_ENABLED!=='true'||unavailable)return null
 async function write(remove=false){
  if(!state?.title||pending.current||!isCurrent()||(!remove&&(!file||!confirmed)))return
  pending.current=true;setBusy(true);setMessage('')
  try{
   if(!await verifyAdmin()||!isCurrent())return
   const headers:Record<string,string>={'x-notice-revision':String(state.revision),'x-art-id':state.art?.id||''}
   if(file&&!remove){headers['Content-Type']=file.type;headers['x-art-alt']=encodeURIComponent(alt.trim());headers['x-art-rights']='confirmed'}
   const r=await fetch(endpoint,{method:remove?'DELETE':'POST',headers,body:remove?undefined:file,cache:'no-store'})
   if(!isCurrent())return
   if(r.status===409){await load();if(isCurrent())setMessage('O aviso mudou. Revise o novo aviso antes de tentar novamente.');return}
   if(!r.ok){setMessage('Não foi possível atualizar. Use uma imagem estática JPG, PNG ou WebP de até 4 MB.');return}
   await load();if(isCurrent())setMessage(remove?'Imagem removida.':'Imagem publicada no aviso atual.')
  }catch{if(isCurrent())setMessage('Não foi possível confirmar a operação. Recarregue antes de repetir.')}
  finally{pending.current=false;setBusy(false)}
 }
 return <section className="admin-section managed-partner-art"><h2>Imagem do aviso público</h2><p>A imagem será associada à versão atual do aviso publicado. Qualquer alteração de versão exige selecionar novamente a imagem.</p>
 {state?.title?<><p><strong>{state.title}</strong></p>{state.art?<img className="nova-landing-notice-art" src={'/api/nova-landing-art/image?id='+encodeURIComponent(state.art.id)} alt={state.art.alt}/>:null}
 <label>Arquivo JPG, PNG ou WebP<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);setConfirmed(false)}}/></label>
 <label>Descrição da imagem (vazia se decorativa)<input value={alt} maxLength={180} disabled={busy} onChange={e=>setAlt(e.target.value)}/></label>
 <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> Tenho autorização para publicar esta imagem no aviso acima.</label>
 <div><button type="button" className="primary-button" disabled={busy||!file||!confirmed} onClick={()=>void write()}>Publicar imagem</button> {state.art?<button type="button" className="secondary-button" disabled={busy} onClick={()=>void write(true)}>Remover imagem</button>:null}</div></>:<p>Publique primeiro um aviso usando o painel acima.</p>}
 <button type="button" className="ghost-button" disabled={busy} onClick={()=>void load()}>Atualizar estado do aviso</button>
 {message?<p role="status">{message}</p>:null}</section>
}
