'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

function visible(element:HTMLElement){
 return !element.closest('[hidden],[inert],[aria-hidden="true"]')&&element.getClientRects().length>0&&getComputedStyle(element).visibility==='visible'
}

function currentContent(){
 const mains=Array.from(document.querySelectorAll<HTMLElement>('main,[role="main"]')).filter(visible)
 return mains.flatMap(main=>Array.from(main.querySelectorAll<HTMLElement>('h1'))).find(visible)||mains[0]
}

function focusContent(target:HTMLElement){
 const hadTabIndex=target.hasAttribute('tabindex')
 if(!hadTabIndex)target.tabIndex=-1
 target.dataset.novaSkipTarget='true'
 const cleanup=()=>{
  delete target.dataset.novaSkipTarget
  if(!hadTabIndex)target.removeAttribute('tabindex')
 }
 target.focus({preventScroll:true})
 if(document.activeElement===target){
  target.addEventListener('blur',cleanup,{once:true})
  target.scrollIntoView({block:'start',behavior:'instant'})
 }else cleanup()
}

/** Select current visible content at activation time, including SPA route
 * transitions and legacy views with hidden sections. A short-lived observer
 * follows a replaced loading landmark, never overrides subsequent user input. */
export function NovaSkipLink(){
 const { t } = useUiLocale()
  return <a className="skip-link nova-skip-link" href="#main" onClick={event=>{
  let target=currentContent()
  if(!target)return
  event.preventDefault()
  const page=window.location.href
  focusContent(target)
  const observer=new MutationObserver(()=>{
   if(window.location.href!==page){stop();return}
   if(target?.isConnected)return
   if(document.activeElement!==document.body&&document.activeElement!==document.documentElement){stop();return}
   const replacement=currentContent()
   if(replacement){target=replacement;focusContent(replacement)}
  })
  observer.observe(document.body,{childList:true,subtree:true})
  const deadline=window.setTimeout(stop,3000)
  function stop(){
   observer.disconnect();clearTimeout(deadline)
   document.removeEventListener('pointerdown',stop,true);document.removeEventListener('keydown',stop,true)
  }
  document.addEventListener('pointerdown',stop,true)
  document.addEventListener('keydown',stop,true)
 }}>{t("Pular para o conteúdo")}</a>
}
