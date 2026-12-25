'use client'

import {useLayoutEffect,useRef} from 'react'

/** Navigation (not a modal): move focus into an opened disclosure, permit
 * normal Tab out of it, and make dismissal predictable for keyboard users. */
export function useNavigationDisclosure(open:boolean,setOpen:(open:boolean)=>void){
 const panelRef=useRef<HTMLElement>(null),triggerRef=useRef<HTMLButtonElement>(null)
 const close=()=>{setOpen(false);triggerRef.current?.focus({preventScroll:true})}
 useLayoutEffect(()=>{
  if(!open)return
  const panel=panelRef.current,trigger=triggerRef.current
  if(!panel||!trigger||!trigger.getClientRects().length)return
  const first=panel.querySelector<HTMLElement>('[data-nova-menu-initial-focus]')||panel
  // React has committed the open class. A synchronous focus avoids depending
  // on an animation frame (which may be suspended on background/WebKit views).
  first.focus({preventScroll:true})
  const retry=window.setTimeout(()=>{
   if(document.activeElement===trigger&&getComputedStyle(panel).visibility==='visible')first.focus({preventScroll:true})
  },120)
  function onKey(event:KeyboardEvent){
   const active=document.activeElement
   if(event.key==='Escape'&&(panel?.contains(active)||active===trigger)){
    event.preventDefault();setOpen(false);trigger?.focus({preventScroll:true})
   }
  }
  function onFocus(event:FocusEvent){
   const target=event.target
   if(target instanceof Node&&!panel?.contains(target)&&target!==trigger)setOpen(false)
  }
  function onPointer(event:PointerEvent){
   const target=event.target
   if(target instanceof Node&&!panel?.contains(target)&&!trigger?.contains(target))setOpen(false)
  }
  document.addEventListener('keydown',onKey)
  document.addEventListener('focusin',onFocus)
  document.addEventListener('pointerdown',onPointer)
  return()=>{clearTimeout(retry);document.removeEventListener('keydown',onKey);document.removeEventListener('focusin',onFocus);document.removeEventListener('pointerdown',onPointer)}
 },[open,setOpen])
 return {panelRef,triggerRef,close}
}
