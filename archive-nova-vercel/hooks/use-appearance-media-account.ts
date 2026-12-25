'use client'
import {useEffect,useState} from 'react'
import {getAppearanceAccount,isAppearanceAccount,isAppearanceAccountReady,subscribeAppearance,type AppearanceAccount} from '@/lib/nova-appearance'
// Local media is keyed to the active account context, not a server data store.
// Wait for the initial Auth state before reading any guest or account bytes.
export function useAppearanceMediaAccount(){
 const [scope,setScope]=useState<AppearanceAccount|null>(null)
 useEffect(()=>{
  const sync=()=>{const next=isAppearanceAccountReady()?getAppearanceAccount():null;setScope(prev=>prev?.generation===next?.generation&&prev?.id===next?.id?prev:next)}
  sync();return subscribeAppearance(sync)
 },[])
 return scope&&isAppearanceAccount(scope)?scope:null
}
