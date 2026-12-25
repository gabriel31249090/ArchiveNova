'use client'

import {useEffect,useState,useRef,type RefObject} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
export const PROFILE_MEDIA_ENABLED=process.env.NEXT_PUBLIC_NOVA_PROFILE_MEDIA==='true'
type Kind='avatar'|'banner'
export type ProfileMedia={kind:Kind;asset_id:string;frames:number;width:number;height:number;duration_ms:number}
export type MediaMap=Partial<Record<Kind,ProfileMedia>>
export function profileMediaUrl(id:string,media:ProfileMedia,animated=false){
 return '/api/profile-media/'+encodeURIComponent(id)+'/'+media.kind+'?variant='+(animated&&media.frames>1?'animation':'poster')+'&v='+encodeURIComponent(media.asset_id)
}
export function useProfileMedia(client:SupabaseClient|null,id?:string,blocked=false,viewerKey=0){
 const [result,setResult]=useState<{id:string;viewerKey:number;media:MediaMap;permissions?:{avatar_allowed:boolean;banner_allowed:boolean}}|null>(null)
 useEffect(()=>{
  setResult(null)
  if(!PROFILE_MEDIA_ENABLED||!client||!id||blocked)return
  let active=true;const controller=new AbortController()
  void (async()=>{try{
   const [{data,error},visibility]=await Promise.all([client.from('profile_media_assets').select('kind,asset_id,frames,width,height,duration_ms').eq('owner_id',id).abortSignal(controller.signal),client.rpc('nova_profile_media_visibility',{target_owner:id}).abortSignal(controller.signal)])
   if(active&&!error&&!visibility.error&&typeof visibility.data?.avatar_allowed==='boolean'&&typeof visibility.data?.banner_allowed==='boolean'){const media:MediaMap={};for(const row of data||[])if(row.kind==='avatar'||row.kind==='banner')media[row.kind as Kind]=row as ProfileMedia;setResult({id,viewerKey,media,permissions:visibility.data})}
  }catch{/* Existing profile remains available. */}})()
  return()=>{active=false;controller.abort()}
 },[client,id,blocked,viewerKey])
 const media=!blocked&&result!==null&&result.id===id&&result.viewerKey===viewerKey?result?.media||{}:{}
 function update(kind:Kind,item?:ProfileMedia){if(!id)return;setResult(old=>{const media=old?.id===id&&old.viewerKey===viewerKey?{...old.media}:{};if(item)media[kind]=item;else delete media[kind];return{id,viewerKey,media,permissions:old?.id===id&&old.viewerKey===viewerKey?old.permissions:undefined}})}
 return {media,update,ready:!PROFILE_MEDIA_ENABLED||(!blocked&&result!==null&&result.id===id&&result.viewerKey===viewerKey&&Boolean(result.permissions)),permissions:!blocked&&result!==null&&result.id===id&&result.viewerKey===viewerKey?result.permissions:undefined}
}
export function ProfileMediaUpload({id,kind,media,onChange}:{id:string;kind:Kind;media?:ProfileMedia;onChange:(item?:ProfileMedia)=>void}){
 const [file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 const input=useRef<HTMLInputElement>(null)
 async function submit(remove=false){
  if(busy||(!remove&&!file))return
  if(!remove&&file&&(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)||file.size>4*1024*1024)){setNotice('Escolha uma imagem PNG, JPG, WebP estática ou GIF de até 4 MB.');return}
  setBusy(true);setNotice('')
  try{
   const res=await fetch('/api/profile-media/'+encodeURIComponent(id)+'/'+kind,{method:remove?'DELETE':'POST',cache:'no-store',credentials:'same-origin',...(remove?{}:{headers:{'Content-Type':file!.type},body:file})})
   const json=await res.json().catch(()=>({}))
   if(!res.ok){setNotice(res.status===429?'Limite temporário de envio. Tente mais tarde.':res.status===400?'Imagem inválida, muito grande ou animação longa.':res.status===403?'Envio indisponível para esta conta.':'Não foi possível alterar a imagem. Tente novamente.');return}
   if(remove){onChange();setNotice('Imagem enviada removida. Seu link anterior continua salvo.')}
   else{onChange(json as ProfileMedia);setNotice('Imagem pública atualizada.');setFile(null);if(input.current)input.current.value=''}
  }catch{setNotice('Conexão indisponível. Nenhuma alteração confirmada.')}
  finally{setBusy(false)}
 }
 return <div className="nova-media-upload" style={{display:'grid',gap:8,minWidth:0,padding:12,border:'1px solid var(--border, #8884)',borderRadius:12}}>
  <label>{kind==='avatar'?'Enviar avatar':'Enviar banner'}<input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);setNotice('')}}/></label>
  <small>PNG/JPG/WebP ou GIF de até 4 MB. Animação: até 60 quadros e 10 segundos; visitantes veem uma imagem estática até escolherem reproduzir.</small>
  {media?<img src={profileMediaUrl(id,media)} alt={kind==='avatar'?'Avatar enviado':'Banner enviado'} style={{width:'100%',maxHeight:kind==='avatar'?112:90,objectFit:'contain',borderRadius:8}} decoding="async"/>:null}
  <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
   <button type="button" className="secondary-button" disabled={busy||!file} onClick={()=>void submit()}>{busy?'Aguarde…':'Enviar ao perfil público'}</button>
   {media?<button type="button" className="ghost-button" disabled={busy} onClick={()=>void submit(true)}>Remover imagem enviada</button>:null}
  </div>
  {notice?<small role="status">{notice}</small>:null}
 </div>
}
export function useProfileAnimation(active:boolean,area:RefObject<HTMLElement|null>){
 const [requested,setRequested]=useState(false),[allowed,setAllowed]=useState(false),[visible,setVisible]=useState(false)
 useEffect(()=>{
  if(!active){setRequested(false);return}
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
  const connection=(navigator as Navigator&{connection?:{saveData?:boolean;addEventListener?:(type:string,listener:()=>void)=>void;removeEventListener?:(type:string,listener:()=>void)=>void}}).connection
  const update=()=>{const effects=document.documentElement.dataset.novaEffects;setAllowed(!motion.matches&&!connection?.saveData&&!document.hidden&&effects!=='off'&&effects!=='reduced')}
  let onScreen=false
  const io=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{onScreen=entries.some(e=>e.isIntersecting);setVisible(onScreen)},{threshold:.05}):null
  if(area.current&&io)io.observe(area.current);else setVisible(true)
  update();motion.addEventListener('change',update);document.addEventListener('visibilitychange',update);connection?.addEventListener?.('change',update)
  const observer=new MutationObserver(update);observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-nova-effects']})
  return()=>{motion.removeEventListener('change',update);document.removeEventListener('visibilitychange',update);connection?.removeEventListener?.('change',update);observer.disconnect();io?.disconnect();setVisible(false)}
 },[active,area])
 return {playing:active&&requested&&allowed&&visible,allowed,requested,setRequested}
}
