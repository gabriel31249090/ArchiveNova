'use client'

import {useCallback,useEffect,useRef,useState} from 'react'
import {getVerifiedBrowserUser,type createClient} from '@/lib/supabase/client'

type Client=ReturnType<typeof createClient>
export type PrivateViewer={id:string;epoch:number;isCurrent:()=>boolean;authorize:()=>Promise<string|null>}

/** Invalidate on identity changes synchronously, before asynchronous reads can commit.
 * A fresh keyed child contains all account-local UI and pending confirmation state.
 * Never run network/auth methods inside the Supabase auth callback. */
export function usePrivateViewer(client:Client|null,routeKey:string){
  const route=useRef(routeKey);route.current=routeKey
  const generation=useRef(0),active=useRef<{id:string|null;epoch:number}|null>(null)
  const [state,setState]=useState<{id:string|null;epoch:number}|null>(null)
  useEffect(()=>{
    if(!client)return
    let live=true,authEvents=0
    const receive=(id:string|null)=>{
      if(!live||(active.current&&active.current.id===id))return
      const next={id,epoch:++generation.current}
      active.current=next;setState(next)
    }
    const first=++authEvents
    const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
      if(event==='INITIAL_SESSION')return
      ++authEvents;receive(session?.user.id||null)
    })
    void getVerifiedBrowserUser(client).then(({data})=>{if(first===authEvents)receive(data.user?.id||null)}).catch(()=>{if(first===authEvents)receive(null)})
    return()=>{live=false;++authEvents;active.current=null;subscription.unsubscribe()}
  },[client])
  const epoch=state?.epoch,id=state?.id
  const isCurrent=useCallback(()=>epoch!==undefined&&active.current?.epoch===epoch&&route.current===routeKey,[epoch,routeKey])
  const authorize=useCallback(async()=>{
    if(!client||!id||!isCurrent())return null
    try{
      const {data}=await getVerifiedBrowserUser(client)
      if(!isCurrent()||data.user?.id!==id)return null
      const {data:{session}}=await client.auth.getSession()
      // Pin the verified account's short-lived bearer to this request. The
      // client otherwise resolves its current token asynchronously at fetch time.
      return isCurrent()&&session?.user.id===id?session.access_token:null
    }catch{return null}
  },[client,id,isCurrent])
  return {ready:!client||Boolean(state&&isCurrent()),viewer:client&&id&&isCurrent()?{id,epoch:epoch!,isCurrent,authorize}:null}
}

/** RPC scoped to a verified viewer with a bearer pinned before dispatch.
 * No request or UI result is accepted once the account or route changed. */
export function usePrivateRpc(client:Client,viewer:PrivateViewer){
  const {authorize,isCurrent}=viewer
  return useCallback(async(name:string,args?:Record<string,unknown>)=>{
    const token=await authorize()
    if(!token)return {data:null,error:{message:'SESSION_CHANGED'}}
    const result=await client.rpc(name,args).setHeader('Authorization','Bearer '+token)
    return isCurrent()?result:{data:null,error:{message:'SESSION_CHANGED'}}
  },[client,authorize,isCurrent])
}
