'use client'

import {useCallback,useEffect,useRef,useState} from 'react'
import {getVerifiedBrowserUser,type createClient} from '@/lib/supabase/client'

/** Reuse the existing permission-filtered RPC. Never retain results from a
 * different signed-in viewer or route while a fresh authorization is loading.
 * Auth callbacks only update state, avoiding nested Supabase auth operations.
 */
export function useAuthorizedListPayload<T>(client:ReturnType<typeof createClient>|null,rpc:string,args:Record<string,string|number|boolean>,failure:string,requireAuth=false){
 const routeKey=rpc+JSON.stringify(args)
 const routeRef=useRef(routeKey);routeRef.current=routeKey
 const [result,setResult]=useState<{route:string;epoch:number;data:T|null;error:string}|null>(null)
 const [viewer,setViewer]=useState<{id:string|null;epoch:number}|null>(null)
 const activeViewer=useRef<{id:string|null;epoch:number}|null>(null)
 const authEvent=useRef(0)
 const request=useRef<AbortController|null>(null)
 useEffect(()=>{
  if(!client)return
  let active=true
  function receive(id:string|null){
   if(!active||activeViewer.current?.id===id)return
   const next={id,epoch:(activeViewer.current?.epoch||0)+1}
   activeViewer.current=next;request.current?.abort();setResult(null);setViewer(next)
  }
  const initial=++authEvent.current
  const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
   if(event==='INITIAL_SESSION')return
   ++authEvent.current;receive(session?.user.id||null)
  })
  void getVerifiedBrowserUser(client).then(({data})=>{if(initial===authEvent.current)receive(data.user?.id||null)}).catch(()=>{if(initial===authEvent.current)receive(null)})
  return()=>{active=false;++authEvent.current;request.current?.abort();subscription.unsubscribe();activeViewer.current=null}
 },[client])
 const load=useCallback(async(retainCurrent=false)=>{
  if(!client||!viewer||viewer.epoch!==activeViewer.current?.epoch||routeRef.current!==routeKey)return
  if(requireAuth&&!viewer.id){setResult({route:routeKey,epoch:viewer.epoch,data:null,error:''});return}
  request.current?.abort();const controller=new AbortController();request.current=controller
  if(!retainCurrent)setResult(null)
  try{
   const {data,error}=await client.rpc(rpc,args).abortSignal(controller.signal)
   if(controller.signal.aborted||viewer.epoch!==activeViewer.current?.epoch||routeRef.current!==routeKey)return
   setResult({route:routeKey,epoch:viewer.epoch,data:error||!data?null:data as T,error:error||!data?failure:''})
  }catch{
   if(!controller.signal.aborted&&viewer.epoch===activeViewer.current?.epoch&&routeRef.current===routeKey)setResult({route:routeKey,epoch:viewer.epoch,data:null,error:failure})
  }
 },[viewer,client,rpc,args,routeKey,failure,requireAuth])
 useEffect(()=>{void load();return()=>request.current?.abort()},[load])
 function update(produce:(data:T)=>T){
  setResult(previous=>routeRef.current===routeKey&&previous?.route===routeKey&&previous.epoch===viewer?.epoch&&viewer.epoch===activeViewer.current?.epoch&&previous.data?{...previous,data:produce(previous.data)}:previous)
 }
 const current=result?.route===routeKey&&result.epoch===viewer?.epoch&&viewer.epoch===activeViewer.current?.epoch?result:null
 return {payload:current?.data||null,loading:!!client&&!current,error:client?current?.error||'':'Supabase não configurado.',load,update,viewerId:activeViewer.current?.epoch===viewer?.epoch?viewer?.id||null:null,viewerReady:!!viewer&&activeViewer.current?.epoch===viewer.epoch,viewerKey:viewer?.epoch??0,viewerIs:(id:string|null)=>Boolean(routeRef.current===routeKey&&viewer&&activeViewer.current?.epoch===viewer.epoch&&activeViewer.current.id===id)}
}
