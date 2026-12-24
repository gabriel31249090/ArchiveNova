'use client'
import {useEffect,useRef,useState} from 'react'

type TurnstileWidget={render:(container:HTMLElement,options:Record<string,unknown>)=>string;remove:(id:string)=>void}
declare global {interface Window {turnstile?:TurnstileWidget}}
const SITE_KEY=process.env.NEXT_PUBLIC_NOVA_TURNSTILE_SITE_KEY||''
const SCRIPT_ID='nova-turnstile-script'

/** Load only after the queue API requests verification; never on public browsing. */
export function NovaQueueChallenge({onToken}:{onToken:(token:string|null)=>void}){
 const host=useRef<HTMLDivElement>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0)
 useEffect(()=>{
  onToken(null);setError('')
  if(!SITE_KEY){setError('A verificação não foi configurada. Tente mais tarde.');return}
  let widget:string|undefined,active=true
  const mount=()=>{
   if(!active||!host.current||!window.turnstile||widget!==undefined)return
   try{widget=window.turnstile.render(host.current,{sitekey:SITE_KEY,action:'nova_queue',theme:'auto',callback:(token:unknown)=>{if(active&&typeof token==='string'&&token.length>0&&token.length<=2048){onToken(token);setError('')}},'expired-callback':()=>{if(active){onToken(null);setError('A verificação expirou. Renove o desafio.')}},'error-callback':()=>{if(active){onToken(null);setError('Não foi possível concluir a verificação. Tente novamente.')}}})}
   catch{if(active)setError('Não foi possível abrir a verificação. Tente novamente.')}
  }
  const failed=()=>{if(active){setError('Não foi possível carregar a verificação. Tente novamente.');document.getElementById(SCRIPT_ID)?.remove()}}
  let script=document.getElementById(SCRIPT_ID) as HTMLScriptElement|null
  if(window.turnstile)mount()
  else{
   if(!script){script=document.createElement('script');script.id=SCRIPT_ID;script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.defer=true;document.head.appendChild(script)}
   script.addEventListener('load',mount);script.addEventListener('error',failed)
  }
  const timer=window.setTimeout(()=>{if(active&&widget===undefined){if(window.turnstile)mount();else failed()}},12000)
  return()=>{active=false;window.clearTimeout(timer);script?.removeEventListener('load',mount);script?.removeEventListener('error',failed);if(widget!==undefined)try{window.turnstile?.remove(widget)}catch{}}
 },[onToken,retry])
 return <section aria-label="Verificação de segurança"><p>Confirme que você não é um robô para continuar o cadastro.</p><div ref={host}/>{error&&<p role="status">{error} {SITE_KEY&&<button type="button" className="ghost-button" onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button>}</p>}</section>
}
