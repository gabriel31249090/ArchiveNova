'use client'
import Link from 'next/link'
import {useEffect,useMemo,useRef,useState} from 'react'
import {createClient,getVerifiedBrowserUser} from '@/lib/supabase/client'
import {parseBlockList,type BlockList,type BlockedProfile} from '@/lib/nova-block-management'
import {NovaHeader} from '@/components/shared/nova-header'
import {useNovaConfirm} from '@/components/ui/nova-confirm'

export function BlockManagement(){
 const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
 const client=useMemo(()=>configured?createClient():null,[configured])
 const {ask,dialog}=useNovaConfirm()
 const [actor,setActor]=useState<string|null>(null),[ready,setReady]=useState(false),[list,setList]=useState<BlockList|null>(null)
 const [offset,setOffset]=useState(0),[revision,setRevision]=useState(0),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const currentList=list?.offset===offset?list:null
 const actorRef=useRef<string|null|undefined>(undefined),generation=useRef(0),pending=useRef<AbortController|null>(null)
 useEffect(()=>{
  if(!client){setReady(true);return}
  let active=true,epoch=0
  function receive(id:string|null){
   if(!active||actorRef.current===id)return
   actorRef.current=id;++generation.current;pending.current?.abort();pending.current=null
   setActor(id);setReady(true);setList(null);setOffset(0);setLoading(Boolean(id));setBusy(false);setMessage('')
  }
  const first=++epoch
  void getVerifiedBrowserUser(client).then(({data})=>{if(epoch===first)receive(data.user?.id||null)}).catch(()=>{if(epoch===first)receive(null)})
  const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{if(event!=='INITIAL_SESSION'){++epoch;receive(session?.user.id||null)}})
  return()=>{active=false;++epoch;++generation.current;actorRef.current=undefined;pending.current?.abort();subscription.unsubscribe()}
 },[client])
 useEffect(()=>{
  if(!client||!actor||actor!==actorRef.current)return
  const epoch=generation.current,controller=new AbortController();pending.current=controller
  setLoading(true);setList(null)
  const current=()=>!controller.signal.aborted&&generation.current===epoch&&actorRef.current===actor
  const deadline=window.setTimeout(()=>controller.abort(),10000)
  void Promise.resolve(client.rpc('nova_my_blocked_profiles',{target_owner:actor,offset_count:offset}).abortSignal(controller.signal)).then(({data,error})=>{
   if(!current())return
   const result=!error?parseBlockList(data,offset):null
   if(!result){setMessage('Não foi possível consultar seus bloqueios.');return}
   setList(result)
  }).catch(()=>{if(current())setMessage('Não foi possível consultar seus bloqueios.')}).finally(()=>{
   window.clearTimeout(deadline)
   if(generation.current===epoch&&actorRef.current===actor){if(controller.signal.aborted&&pending.current===controller)setMessage('Tempo de consulta esgotado.');if(pending.current===controller){pending.current=null;setLoading(false)}}
  })
  return()=>{controller.abort();window.clearTimeout(deadline)}
 },[client,actor,offset,revision])
 async function unblock(item:BlockedProfile){
  if(!client||!actor||actorRef.current!==actor||busy||loading)return
  const epoch=generation.current
  if(!(await ask({title:'Desbloquear esta conta?',description:'As obras e posts que estiverem disponíveis para você poderão voltar a aparecer. Isso não restaura o acompanhamento.',confirmLabel:'Desbloquear'})))return
  if(epoch!==generation.current||actorRef.current!==actor)return
  setBusy(true);setMessage('')
  try{
   const {data,error}=await client.rpc('nova_set_user_block',{target_owner:actor,target_user:item.id,desired_blocked:false})
   if(epoch!==generation.current||actorRef.current!==actor)return
   if(error||data!==false){setMessage('Não foi possível confirmar o desbloqueio.');return}
   setMessage('Conta desbloqueada.');setList(null);setOffset(0);setRevision(x=>x+1)
  }catch{if(epoch===generation.current)setMessage('Não foi possível confirmar o desbloqueio.')}
  finally{if(epoch===generation.current)setBusy(false)}
 }
 return <><NovaHeader title="Pessoas bloqueadas"/><main className="settings-page nova-blocks-page" id="main">
  <section className="settings-head"><div><p className="eyebrow">NovaCare · Privacidade</p><h1>Pessoas bloqueadas</h1><p>Gerencie somente as contas que você bloqueou. O Archive não mostra quem bloqueou você.</p></div><Link href="/settings/appearance" className="secondary-button" prefetch={false}>Voltar às configurações</Link></section>
  <section className="settings-card" aria-busy={loading||busy}><h2>Seus bloqueios</h2>
   {!ready?<p role="status">Consultando sua conta…</p>:!actor?<><p>Entre na sua conta para ver seus bloqueios.</p><Link href="/explore?auth=login&return=%2Fsettings%2Fblocks" className="primary-button" prefetch={false}>Entrar</Link></>:<>
    {loading||(list&&!currentList)?<p role="status">Carregando sua lista…</p>:currentList?<>
     {currentList.items.length?<ul className="nova-blocks-list">{currentList.items.map(item=><li key={item.id} className="nova-blocks-row"><div><strong>{item.display_name||item.username||'Conta indisponível'}</strong>{item.username?<small>@{item.username}</small>:<small>Você ainda pode desbloquear esta conta.</small>}</div><button type="button" className="secondary-button" disabled={busy} aria-label={'Desbloquear '+(item.username?'@'+item.username:'conta indisponível')} onClick={()=>void unblock(item)}>Desbloquear</button></li>)}</ul>:<p>Nenhuma conta bloqueada nesta página.</p>}
     <div className="nova-blocks-nav"><button type="button" className="secondary-button" disabled={!offset||busy} onClick={()=>setOffset(x=>Math.max(0,x-50))}>Página anterior</button><span>Página {offset/50+1}</span><button type="button" className="secondary-button" disabled={!currentList.has_more||busy} onClick={()=>setOffset(x=>x+50)}>Próxima página</button></div>
    </>:<button type="button" className="secondary-button" disabled={busy} onClick={()=>setRevision(x=>x+1)}>Tentar novamente</button>}
    <p role="status" aria-live="polite">{message}</p>
   </>}
  </section>
 </main>{dialog}</>
}
