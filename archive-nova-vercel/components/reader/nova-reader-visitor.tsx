'use client'

import {useEffect,useState} from 'react'
import {NOVA_CONTEXT_VISITS_ENABLED,readReaderVisitor,readerVisitorKey,writeReaderVisitor} from '@/lib/nova-context-visits'

/** Explicit, per-account-in-this-browser opt-in. No server-side preference. */
export function useReaderVisitor(accountId:string|null){
 const [choice,setChoice]=useState<{account:string|null;enabled:boolean}|null>(null)
 useEffect(()=>{
  if(!NOVA_CONTEXT_VISITS_ENABLED)return
  function refresh(){
   try{setChoice({account:accountId,enabled:readReaderVisitor(window.localStorage,accountId)})}
   catch{setChoice({account:accountId,enabled:false})}
  }
  refresh()
  const onStorage=(event:StorageEvent)=>{if(event.key===readerVisitorKey(accountId)||event.key===null)refresh()}
  window.addEventListener('storage',onStorage)
  return()=>window.removeEventListener('storage',onStorage)
 },[accountId])
 const enabled=NOVA_CONTEXT_VISITS_ENABLED&&choice?.account===accountId&&choice.enabled
 function toggle(next:boolean){
  try{
   if(!writeReaderVisitor(window.localStorage,accountId,next)){
    // Storage blocked: no durable opt-in and no automatic event.
    setChoice({account:accountId,enabled:false});return false
   }
   setChoice({account:accountId,enabled:next});return true
  }catch{setChoice({account:accountId,enabled:false});return false}
 }
 return {enabled,available:NOVA_CONTEXT_VISITS_ENABLED,toggle}
}
