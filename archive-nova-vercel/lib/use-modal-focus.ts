'use client'
import {useLayoutEffect,useRef} from 'react'

const selector='a[href],button,input,textarea,select,summary,[tabindex],[contenteditable="true"],audio[controls],video[controls]'
const nonVisual=new Set(['SCRIPT','STYLE','LINK','META','NOSCRIPT','TEMPLATE'])
function tabStops(panel:HTMLElement){
 const all=Array.from(panel.querySelectorAll<HTMLElement>(selector)).filter(el=>el.tabIndex>=0&&!el.matches(':disabled,input[type="hidden"]')&&!el.closest('[inert],[hidden]')&&el.getClientRects().length>0&&getComputedStyle(el).visibility==='visible')
 // A named radio group represents one Tab stop. Arrow keys remain native.
 return all.filter(el=>{
  if(!(el instanceof HTMLInputElement)||el.type!=='radio'||!el.name)return true
  const group=all.filter((item):item is HTMLInputElement=>item instanceof HTMLInputElement&&item.type==='radio'&&item.name===el.name&&item.form===el.form)
  return el===(group.find(item=>item.checked)||group[0])
 }).sort((a,b)=>(a.tabIndex||Number.MAX_SAFE_INTEGER)-(b.tabIndex||Number.MAX_SAFE_INTEGER))
}

/** A modal remains a modal for keyboard users, including during async loading.
 * Preserve the pre-existing inert state of surrounding UI. Attach only while
 * the modal is mounted; use a visible initial heading with tabIndex=-1. */
export function useModalFocus<T extends HTMLElement>(active:boolean,onClose:()=>void,locked=false){
 const ref=useRef<T>(null),latest=useRef({onClose,locked})
 useLayoutEffect(()=>{latest.current={onClose,locked}},[onClose,locked])
 useLayoutEffect(()=>{
  const panel=ref.current
  if(!active||!panel)return
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null
  const initial=()=>panel.querySelector<HTMLElement>('[data-modal-initial]')||tabStops(panel)[0]||panel
  const focusInitial=()=>initial().focus({preventScroll:true})
  const changed=new Set<HTMLElement>(),parents:HTMLElement[]=[]
  const maskSiblings=()=>{
   let branch:HTMLElement=panel
   while(branch.parentElement){
    const parent=branch.parentElement
    for(const child of Array.from(parent.children)){
     if(child!==branch&&child instanceof HTMLElement&&!nonVisual.has(child.tagName)&&!child.inert){child.inert=true;changed.add(child)}
    }
    if(!parents.includes(parent))parents.push(parent)
    if(parent===document.body)break
    branch=parent
   }
  }
  // Move the focus before masking the previously focused control.
  focusInitial();maskSiblings()
  const observer=new MutationObserver(maskSiblings)
  for(const parent of parents)observer.observe(parent,{childList:true})
  const key=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){
    event.preventDefault();event.stopPropagation()
    if(!latest.current.locked)latest.current.onClose()
    return
   }
   if(event.key!=='Tab')return
   const items=tabStops(panel),index=items.indexOf(document.activeElement as HTMLElement)
   event.preventDefault();event.stopPropagation()
   if(!items.length){focusInitial();return}
   const next=index<0?(event.shiftKey?items.length-1:0):(index+(event.shiftKey?-1:1)+items.length)%items.length
   items[next].focus()
  }
  const focus=(event:FocusEvent)=>{if(event.target instanceof Node&&!panel.contains(event.target))focusInitial()}
  document.addEventListener('keydown',key,true);document.addEventListener('focusin',focus,true)
  return()=>{
   observer.disconnect();document.removeEventListener('keydown',key,true);document.removeEventListener('focusin',focus,true)
   for(const el of changed)el.inert=false
   // Restoration must not steal focus from a new page or an explicitly focused editor.
   if(previous?.isConnected&&(document.activeElement===document.body||panel.contains(document.activeElement)))previous.focus({preventScroll:true})
  }
 },[active])
 // Disabling the currently focused action during a request can move focus to
 // the document in some engines. Re-anchor it without re-opening the modal.
 useLayoutEffect(()=>{const panel=ref.current;if(active&&panel&&!panel.contains(document.activeElement)) (panel.querySelector<HTMLElement>('[data-modal-initial]')||panel).focus({preventScroll:true})},[active,locked])
 return ref
}
