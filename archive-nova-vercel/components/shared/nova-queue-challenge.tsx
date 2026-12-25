'use client'

import {useEffect,useLayoutEffect,useRef,useState} from 'react'

type TurnstileWidget={render:(container:HTMLElement,options:Record<string,unknown>)=>string;remove:(id:string)=>void}
declare global {interface Window {turnstile?:TurnstileWidget}}
const SITE_KEY=process.env.NEXT_PUBLIC_NOVA_TURNSTILE_SITE_KEY||''
const SCRIPT_ID='nova-turnstile-script'
type WidgetSize='normal'|'compact'
type ChallengeState={phase:'loading'|'ready'|'verified'|'error';message:string}

/** Only mount after the registration queue requests verification. A
 * constrained modal uses the provider's supported compact size, not clipping. */
export function NovaQueueChallenge({onToken,theme}:{onToken:(token:string|null)=>void;theme:'light'|'dark'}){
 const region=useRef<HTMLElement>(null),host=useRef<HTMLDivElement>(null)
 const [size,setSize]=useState<WidgetSize|null>(null),[retry,setRetry]=useState(0)
 const [state,setState]=useState<ChallengeState>({phase:'loading',message:'Carregando verificação…'})
 useLayoutEffect(()=>{
  const node=host.current
  if(!node)return
  const measure=()=>{const width=node.getBoundingClientRect().width;if(width>0)setSize(width>=300?'normal':'compact')}
  measure()
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null
  observer?.observe(node)
  window.addEventListener('resize',measure)
  return()=>{observer?.disconnect();window.removeEventListener('resize',measure)}
 },[])
 useEffect(()=>{
  if(!size)return
  onToken(null)
  setState({phase:'loading',message:'Carregando verificação…'})
  if(!SITE_KEY){setState({phase:'error',message:'A verificação não foi configurada. Tente mais tarde.'});return}
  let widget:string|undefined,active=true
  const error=(message:string)=>{if(active){onToken(null);setState({phase:'error',message})}}
  const mount=()=>{
   if(!active||!host.current||!window.turnstile||widget!==undefined)return
   try{
    setState({phase:'ready',message:'Conclua a verificação abaixo para continuar.'})
    widget=window.turnstile.render(host.current,{
     sitekey:SITE_KEY,action:'nova_queue',size,theme,
     callback:(token:unknown)=>{if(active&&typeof token==='string'&&token.length>0&&token.length<=2048){onToken(token);setState({phase:'verified',message:'Verificação concluída. Agora você pode criar sua conta.'})}},
     'expired-callback':()=>error('A verificação expirou. Renove o desafio.'),
     'timeout-callback':()=>error('O tempo da verificação terminou. Tente novamente.'),
     'error-callback':()=>error('Não foi possível concluir a verificação. Tente novamente.'),
     'unsupported-callback':()=>error('Este navegador não conseguiu abrir a verificação. Tente outro navegador.')
    })
   }catch{error('Não foi possível abrir a verificação. Tente novamente.')}
  }
  let script=document.getElementById(SCRIPT_ID) as HTMLScriptElement|null
  const failed=()=>{if(active){error('Não foi possível carregar a verificação. Tente novamente.');if(script&&document.getElementById(SCRIPT_ID)===script)script.remove()}}
  if(window.turnstile)mount()
  else{
   let created=false
   if(!script){script=document.createElement('script');script.id=SCRIPT_ID;script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.defer=true;created=true}
   script.addEventListener('load',mount);script.addEventListener('error',failed)
   if(created)document.head.appendChild(script)
  }
  const timer=window.setTimeout(()=>{if(active&&widget===undefined){if(window.turnstile)mount();else failed()}},12000)
  return()=>{active=false;window.clearTimeout(timer);script?.removeEventListener('load',mount);script?.removeEventListener('error',failed);if(widget!==undefined)try{window.turnstile?.remove(widget)}catch{}}
 },[size,theme,onToken,retry])
 return <section ref={region} className="nova-queue-challenge" aria-label="Verificação de segurança" tabIndex={-1} data-phase={state.phase}>
   <div className="nova-queue-card-heading"><span className="nova-queue-dot" aria-hidden="true"/><div><small>CADASTRO</small><strong>Verificação de segurança</strong></div></div>
   <p className="nova-queue-help">Esta etapa é solicitada somente quando necessária para o cadastro. Você pode continuar navegando sem ela.</p>
   <div ref={host} className="nova-queue-challenge-host"/>
   <p className="nova-queue-message nova-queue-challenge-status" role="status" aria-live="polite" aria-atomic="true">{state.message}</p>
   {state.phase==='error'&&SITE_KEY?<button type="button" className="ghost-button nova-queue-challenge-retry" onClick={()=>{region.current?.focus();setRetry(n=>n+1)}}>Tentar novamente</button>:null}
 </section>
}
