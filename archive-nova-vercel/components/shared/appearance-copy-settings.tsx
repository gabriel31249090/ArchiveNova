'use client'
import {useEffect,useRef,useState} from 'react'
import {createClient} from '@/lib/supabase/client'
import {getAppearanceAccount,isAppearanceAccount,subscribeAppearance,type AppearanceAccount} from '@/lib/nova-appearance'
import {applyAppearanceCopy,copyCurrentAppearance,parseCopyResult,type CopySnapshot} from '@/lib/nova-appearance-copy'
export function AppearanceCopySettings(){
 const [account,setAccount]=useState<AppearanceAccount>({id:null,generation:0}),[remote,setRemote]=useState<CopySnapshot|null>(null)
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[confirmClear,setConfirmClear]=useState(false)
 const current=useRef<AppearanceAccount>({id:null,generation:0}),pending=useRef<AbortController|null>(null),serial=useRef(0)
 useEffect(()=>{
  function identity(){
   const next=getAppearanceAccount()
   if(current.current.id===next.id&&current.current.generation===next.generation)return
   current.current=next;serial.current++;pending.current?.abort();pending.current=null
   setAccount(next);setRemote(null);setBusy(false);setStatus('');setConfirmClear(false)
  }
  const unsubscribe=subscribeAppearance(identity);identity()
  return()=>{serial.current++;pending.current?.abort();pending.current=null;unsubscribe()}
 },[])
 async function request(kind:'get'|'save'|'clear'){
  if(!account.id||!isAppearanceAccount(account)||pending.current)return
  if(kind!=='get'&&!remote)return
  const identity=account,sequence=++serial.current,controller=new AbortController();pending.current=controller
  setBusy(true);setStatus('');setConfirmClear(false)
  const sameRequest=()=>serial.current===sequence&&isAppearanceAccount(identity)
  const stillCurrent=()=>sameRequest()&&!controller.signal.aborted
  const deadline=window.setTimeout(()=>controller.abort(),10000)
  try{
   const client=createClient()
   const response=kind==='get'
    ?await client.rpc('nova_get_appearance_copy',{target_owner:identity.id}).abortSignal(controller.signal)
    :await client.rpc('nova_write_appearance_copy',{target_owner:identity.id,expected_revision:remote!.revision,operation:kind,new_prefs:kind==='save'?copyCurrentAppearance():null}).abortSignal(controller.signal)
   if(!stillCurrent()){if(sameRequest())throw Error('Request expired');return}
   if(response.error)throw response.error
   const result=parseCopyResult(response.data)
   if(!result)throw Error('Invalid snapshot')
   if(result.state==='conflict'){
    setRemote(null);setStatus('A cópia mudou em outro dispositivo. Consulte novamente antes de salvar. Nada local foi alterado.');return
   }
   setRemote(result)
   setStatus(kind==='save'?'Cópia salva na sua conta.':kind==='clear'?'Cópia excluída da sua conta. A aparência local foi mantida.':result.prefs?'Cópia disponível. A aparência local não foi alterada.':'Ainda não há uma cópia na sua conta.')
  }catch{
   if(sameRequest()){setRemote(null);setStatus('Não foi possível confirmar a cópia. Suas preferências locais continuam disponíveis. Consulte novamente.')}
  }finally{
   window.clearTimeout(deadline)
   if(sameRequest()){pending.current=null;setBusy(false)}
  }
 }
 function apply(){
  if(!remote?.prefs||busy||!isAppearanceAccount(account))return
  setStatus(applyAppearanceCopy(remote.prefs)?'Cópia aplicada neste navegador. Sua mídia local foi mantida.':'Cópia aplicada, mas o navegador bloqueou o armazenamento local.')
 }
 const signedIn=Boolean(account.id)
 return <section className="nova-appearance-panel nova-appearance-copy" aria-labelledby="nova-copy-title" aria-busy={busy}>
  <h2 id="nova-copy-title">Aparência em outros dispositivos</h2>
  <p>Opcional. Salve na sua conta apenas as escolhas de cor, moldura, efeitos, surpresas e fundos do Archive. Fotos, vídeos e arquivos de papel de parede nunca são enviados.</p>
  {!signedIn?<p>Entre na sua conta para usar uma cópia. Você pode continuar personalizando neste navegador sem entrar.</p>:<>
   <p>{remote?.prefs?'Existe uma cópia da conta. Você decide se quer aplicá-la ou substituí-la.':remote?'Não há uma cópia salva.':'Consulte a cópia da conta antes de fazer alterações.'}</p>
   <div className="nova-appearance-copy-actions">
    <button type="button" className="secondary-button" disabled={busy} onClick={()=>void request('get')}>Consultar cópia</button>
    <button type="button" className="primary-button" disabled={busy||!remote} onClick={()=>void request('save')}>{remote?.prefs?'Substituir cópia pela aparência local':'Salvar aparência na conta'}</button>
    {remote?.prefs?<><button type="button" className="secondary-button" disabled={busy} onClick={apply}>Aplicar cópia neste navegador</button>
     <button type="button" className="secondary-button" disabled={busy} onClick={()=>setConfirmClear(true)}>Excluir cópia da conta</button></>:null}
   </div>
   {confirmClear?<div className="nova-appearance-copy-confirm"><p>Excluir apenas a cópia da conta? Seus temas e arquivos neste navegador não serão apagados.</p><button type="button" className="secondary-button" disabled={busy} onClick={()=>void request('clear')}>Confirmar exclusão</button> <button type="button" className="secondary-button" onClick={()=>setConfirmClear(false)}>Cancelar</button></div>:null}
  </>}
  <p role="status" aria-live="polite">{busy?'Consultando a conta…':status}</p>
 </section>
}
