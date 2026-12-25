'use client'
import {useEffect,useRef,useState} from 'react'
import {createClient} from '@/lib/supabase/client'

export const SHELF_SYNC_ENABLED=process.env.NEXT_PUBLIC_NOVA_SHELF_SYNC==='true'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
type Status='local'|'loading'|'ready'|'dirty'|'saving'|'unavailable'|'conflict'
type Draft={ids:string[];revision:number|null}
const localKey=(key:string)=>'archiveNovaShelfOrder:v1:'+key
const draftKey=(key:string)=>'archiveNovaShelfSyncDraft:v1:'+key
function ids(value:unknown):string[]{
 return Array.isArray(value)?Array.from(new Set(value.filter((id):id is string=>typeof id==='string'&&uuid.test(id)))).slice(0,1000):[]
}
function readLocal(key?:string){if(!key)return[];try{return ids(JSON.parse(localStorage.getItem(localKey(key))||'[]'))}catch{return[]}}
function readDraft(key?:string):Draft|null{
 if(!key)return null
 try{const raw=JSON.parse(localStorage.getItem(draftKey(key))||'null');if(raw&&Array.isArray(raw.ids))return {ids:ids(raw.ids),revision:Number.isInteger(raw.revision)&&raw.revision>=0?raw.revision:null}}catch{}
 return null
}
function writeLocal(key:string,order:string[]){try{localStorage.setItem(localKey(key),JSON.stringify(order.slice(0,1000)))}catch{}}
function writeDraft(key:string,draft:Draft|null){try{if(draft)localStorage.setItem(draftKey(key),JSON.stringify(draft));else localStorage.removeItem(draftKey(key))}catch{}}
function reply(value:unknown){
 if(!value||typeof value!=='object')return null
 const raw=value as Record<string,unknown>
 if(!Array.isArray(raw.ids)||raw.ids.length>1000||raw.ids.some(id=>typeof id!=='string'||!uuid.test(id)))return null
 return {ids:ids(raw.ids),revision:typeof raw.revision==='number'&&Number.isInteger(raw.revision)&&raw.revision>=0?raw.revision:null}
}
export function useNovaShelfOrder(orderKey?:string,profileOwner?:string){
 const parsed=orderKey?.split(':')
 const editable=Boolean(parsed?.length===2&&['profile','library'].includes(parsed[0])&&uuid.test(parsed[1]))
 const scope=editable?parsed![0]:'profile'
 const owner=editable?parsed![1]:profileOwner
 const enabled=SHELF_SYNC_ENABLED&&Boolean(owner&&uuid.test(owner))
 const [order,setOrder]=useState<string[]>([])
 const [status,setStatus]=useState<Status>('local')
 const [authEpoch,setAuthEpoch]=useState(0)
 const [authViewer,setAuthViewer]=useState<string|null|undefined>(undefined)
 const canEdit=editable&&(!enabled||authViewer===undefined||authViewer===owner)
 const [reloadEpoch,setReloadEpoch]=useState(0)
 const revision=useRef<number|null>(null),generation=useRef(0),lastAuth=useRef<string|null|undefined>(undefined),dirty=useRef(false),busy=useRef(false),forceRemote=useRef(false)
 useEffect(()=>{
  if(!enabled)return
  let sub:{unsubscribe:()=>void}|undefined
  try{sub=createClient().auth.onAuthStateChange((_event,session)=>{
   const next=session?.user.id||null
   if((lastAuth.current!==undefined&&next!==lastAuth.current)||(editable&&next!==owner)){
    generation.current++;busy.current=false;revision.current=null;dirty.current=false;setOrder([]);setStatus('loading');setAuthEpoch(v=>v+1)
   }
   lastAuth.current=next;setAuthViewer(next)
  }).data.subscription}catch{}
  return()=>sub?.unsubscribe()
 },[enabled,editable,owner])
 useEffect(()=>{
  const thisGeneration=++generation.current
  busy.current=false;revision.current=null;dirty.current=false
  if(enabled&&editable&&lastAuth.current!==undefined&&lastAuth.current!==owner){
   setOrder([]);setStatus('unavailable');return
  }
  const stored=editable?readLocal(orderKey):[]
  const draft=editable?readDraft(orderKey):null
  setOrder(stored)
  if(!enabled||!owner){setStatus('local');return}
  setStatus('loading')
  const clearDraft=forceRemote.current;forceRemote.current=false
  let active=true
  async function load(){
   try{
    const result=await createClient().rpc('nova_get_shelf_order',{target_owner:owner,target_scope:scope})
    if(!active||generation.current!==thisGeneration)return
    const value=reply(result.data)
    if(result.error||!value||(editable&&value.revision===null))throw Error('unavailable')
    revision.current=value.revision
    // Only the owner can adopt a private, explicitly saved local draft.
    if(editable&&orderKey&&!clearDraft&&draft){
     setOrder(draft.ids);dirty.current=true
     setStatus(draft.revision!==null&&draft.revision===value.revision?'dirty':'conflict')
    }else if(editable&&orderKey&&!clearDraft&&value.revision===0&&stored.length){
     setOrder(stored);dirty.current=true;writeDraft(orderKey,{ids:stored,revision:0});setStatus('dirty')
    }else{
     setOrder(value.ids);setStatus('ready')
     if(editable&&orderKey){writeLocal(orderKey,value.ids);writeDraft(orderKey,null)}
    }
   }catch{
    if(!active||generation.current!==thisGeneration)return
    dirty.current=Boolean(draft);setStatus('unavailable')
    if(editable&&draft)setOrder(draft.ids)
   }
  }
  void load()
  return()=>{active=false;generation.current++}
 },[enabled,owner,scope,editable,orderKey,authEpoch,reloadEpoch])
 function change(next:string[]){
  if(!canEdit||!orderKey||busy.current||status==='loading'||status==='conflict')return
  const clean=ids(next);setOrder(clean);writeLocal(orderKey,clean)
  if(enabled){dirty.current=true;writeDraft(orderKey,{ids:clean,revision:revision.current});setStatus(revision.current===null?'unavailable':'dirty')}
 }
 async function sync(){
  if(!enabled||!canEdit||!orderKey||!owner||busy.current||!dirty.current||revision.current===null||status==='conflict')return
  const thisGeneration=generation.current
  const expected=revision.current
  const clean=ids(order)
  busy.current=true;setStatus('saving')
  try{
   const result=await createClient().rpc('nova_save_shelf_order',{target_owner:owner,target_scope:scope,ordered_ids:clean,expected_revision:expected})
   if(generation.current!==thisGeneration)return
   if(result.error)throw Error('unavailable')
   if(result.data?.state==='conflict'){setStatus('conflict');return}
   const value=reply(result.data)
   if(result.data?.state!=='saved'||!value||value.revision!==expected+1)throw Error('unavailable')
   revision.current=value.revision;dirty.current=false;setOrder(value.ids);writeLocal(orderKey,value.ids);writeDraft(orderKey,null);setStatus('ready')
  }catch{if(generation.current===thisGeneration)setStatus('unavailable')}
  finally{if(generation.current===thisGeneration)busy.current=false}
 }
 function retry(){if(!enabled||busy.current)return;if(revision.current!==null&&dirty.current&&status!=='conflict')void sync();else setReloadEpoch(v=>v+1)}
 async function keepLocal(){
  if(!enabled||!canEdit||!orderKey||!owner||busy.current||status!=='conflict')return
  const thisGeneration=generation.current;busy.current=true;setStatus('loading')
  try{
   const result=await createClient().rpc('nova_get_shelf_order',{target_owner:owner,target_scope:scope})
   if(generation.current!==thisGeneration)return
   const value=reply(result.data)
   if(result.error||value?.revision===null||!value)throw Error('unavailable')
   revision.current=value.revision;dirty.current=true;writeDraft(orderKey,{ids:order,revision:value.revision});setStatus('dirty')
  }catch{if(generation.current===thisGeneration)setStatus('conflict')}
  finally{if(generation.current===thisGeneration)busy.current=false}
 }
 function useRemote(){if(!enabled||busy.current)return;forceRemote.current=true;setReloadEpoch(v=>v+1)}
 return {order,status,enabled,editable:canEdit,change,sync,retry,useRemote,keepLocal}
}
