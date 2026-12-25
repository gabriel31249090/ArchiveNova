'use client'

import {useCallback,useEffect,useRef,useState} from 'react'
import {getVerifiedBrowserUser,type createClient} from '@/lib/supabase/client'
import type {FandomStat} from '@/lib/types'

type Client=ReturnType<typeof createClient>
/** The active fandom index follows the current viewer's visibility rules.
 * An account change invalidates the entire list, even if a previous request
 * is still pending. Only the existing authenticated RPC supplies these rows.
 */
export function useVisibleFandoms(client:Client|null,limit:number){
 const identity=useRef<string|null|undefined>(undefined),generation=useRef(0),authEpoch=useRef(0)
 const [viewer,setViewer]=useState<{id:string|null;epoch:number}|null>(null)
 const [result,setResult]=useState<{epoch:number;rows:FandomStat[]}|null>(null)
 const [revision,setRevision]=useState(0)
 const pending=useRef<AbortController|null>(null)
 const refresh=useCallback(()=>setRevision(v=>v+1),[])
 useEffect(()=>{
  if(!client)return
  let live=true
  const receive=(id:string|null)=>{
   if(!live||identity.current===id)return
   identity.current=id;const epoch=++generation.current
   pending.current?.abort();setResult(null);setViewer({id,epoch})
  }
  const first=++authEpoch.current
  const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
   if(event==='INITIAL_SESSION')return
   ++authEpoch.current;receive(session?.user.id||null)
  })
  void getVerifiedBrowserUser(client).then(({data})=>{if(authEpoch.current===first)receive(data.user?.id||null)}).catch(()=>{if(authEpoch.current===first)receive(null)})
  return()=>{live=false;++authEpoch.current;++generation.current;identity.current=undefined;pending.current?.abort();subscription.unsubscribe()}
 },[client])
 useEffect(()=>{
  if(!client||!viewer||viewer.epoch!==generation.current)return
  const controller=new AbortController();pending.current=controller
  const current=()=>!controller.signal.aborted&&viewer.epoch===generation.current&&identity.current===viewer.id
  void Promise.resolve(client.rpc('active_fandoms',{limit_count:limit}).abortSignal(controller.signal)).then(({data,error})=>{
   if(!current())return
   const rows=!error&&Array.isArray(data)?data.map(row=>({id:String(row.id),name:String(row.name),slug:String(row.slug),work_count:Number(row.work_count||0),total_words:Number(row.total_words||0)})):[]
   setResult({epoch:viewer.epoch,rows})
  }).catch(()=>{if(current())setResult({epoch:viewer.epoch,rows:[]})})
  return()=>controller.abort()
 },[client,limit,viewer,revision])
 const valid=result!==null&&result.epoch===viewer?.epoch&&result.epoch===generation.current
 return {fandoms:valid?result.rows:[],ready:!client||valid,refresh}
}
