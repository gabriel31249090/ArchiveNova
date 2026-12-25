'use client'
import {createClient} from '@/lib/supabase/client'
import {useEffect} from 'react'
import {applyAppearance,subscribeAppearance,setAppearanceAccount} from '@/lib/nova-appearance'
/** Preserve existing light/dark choices and apply optional local preferences on every route. */
export function SiteTheme(){
 useEffect(()=>{
 const apply=()=>applyAppearance();apply()
 const unsubscribe=subscribeAppearance(apply)
 let authSubscription:{unsubscribe:()=>void}|undefined
 if(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY){
  try{authSubscription=createClient().auth.onAuthStateChange((_event,session)=>setAppearanceAccount(session?.user.id||null)).data.subscription}catch{setAppearanceAccount(null)}
 }else setAppearanceAccount(null)
 return()=>{unsubscribe();authSubscription?.unsubscribe()}
 },[])
 return null
}
