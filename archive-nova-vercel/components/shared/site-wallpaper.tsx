'use client'
import {useEffect,useRef,useState} from 'react'
import {usePathname} from 'next/navigation'
import {readAppearance,subscribeAppearance,isAppearanceAccount,type AppearanceAccount} from '@/lib/nova-appearance'
import {useAppearanceMediaAccount} from '@/hooks/use-appearance-media-account'
import {readWallpaper,WALLPAPER_EVENT,WALLPAPER_SIGNAL,type Wallpaper} from '@/lib/nova-wallpaper'
const SAFE_ROUTES=new Set(['/','/home','/explore','/feed','/posts','/settings/appearance','/faq','/trust','/classics'])
type Connection={saveData?:boolean;effectiveType?:string;addEventListener?:(name:string,cb:()=>void)=>void;removeEventListener?:(name:string,cb:()=>void)=>void}
export function SiteWallpaper(){
 const scope=useAppearanceMediaAccount()
 return scope?<ScopedWallpaper key={scope.generation} scope={scope}/>:null
}
function ScopedWallpaper({scope}:{scope:AppearanceAccount}){
 const path=usePathname(),[record,setRecord]=useState<Wallpaper|null>(null),[enabled,setEnabled]=useState(false),[play,setPlay]=useState(false),[revision,setRevision]=useState(0),[poster,setPoster]=useState(''),[videoUrl,setVideoUrl]=useState(''),[playing,setPlaying]=useState(false)
 const videoRef=useRef<HTMLVideoElement>(null)
 useEffect(()=>{
  const media=matchMedia('(prefers-reduced-motion: reduce)'),conn=(navigator as Navigator&{connection?:Connection}).connection
  const sync=()=>{const pref=readAppearance(),allowed=SAFE_ROUTES.has(path)&&pref.background==='custom'&&pref.palette!=='contrast';setEnabled(allowed);setPlay(allowed&&pref.effects==='full'&&!media.matches&&!document.hidden&&!conn?.saveData&&!['2g','slow-2g'].includes(conn?.effectiveType||''))}
  const changed=()=>setRevision(x=>x+1),storage=(e:StorageEvent)=>{if(e.key===WALLPAPER_SIGNAL)changed()}
  sync();const unsubscribe=subscribeAppearance(sync);media.addEventListener('change',sync);document.addEventListener('visibilitychange',sync);conn?.addEventListener?.('change',sync);window.addEventListener(WALLPAPER_EVENT,changed);window.addEventListener('storage',storage)
  return()=>{unsubscribe();media.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync);conn?.removeEventListener?.('change',sync);window.removeEventListener(WALLPAPER_EVENT,changed);window.removeEventListener('storage',storage)}
 },[path])
 useEffect(()=>{
  setRecord(null);if(!enabled)return
  let alive=true
  const timer=window.setTimeout(()=>{void readWallpaper(scope).then(r=>{if(alive&&isAppearanceAccount(scope))setRecord(r)}).catch(()=>{if(alive&&isAppearanceAccount(scope))setRecord(null)})},180)
  return()=>{alive=false;window.clearTimeout(timer)}
 },[enabled,revision,scope])
 useEffect(()=>{
  if(!record){setPoster('');return}
  const url=URL.createObjectURL(record.poster);setPoster(url);return()=>URL.revokeObjectURL(url)
 },[record])
 useEffect(()=>{
  setVideoUrl('');setPlaying(false);if(!play||record?.kind!=='video'||!record.video)return
  let url='',alive=true,idle:number|undefined
  const mount=()=>{if(alive&&record.video){url=URL.createObjectURL(record.video);setVideoUrl(url)}}
  // Keep the poster visible while hydration/layout tasks are busy. An idle
  // callback with a bounded timeout starts animation without indefinite waits.
  const timer=window.setTimeout(()=>{
   if(!alive)return
   if(typeof window.requestIdleCallback==='function')idle=window.requestIdleCallback(mount,{timeout:1500})
   else mount()
  },500)
  return()=>{alive=false;window.clearTimeout(timer);if(idle!==undefined)window.cancelIdleCallback?.(idle);videoRef.current?.pause();if(url)URL.revokeObjectURL(url)}
 },[play,record])
 useEffect(()=>{if(!enabled||!poster)return;document.documentElement.dataset.novaWallpaperReady='true';return()=>{delete document.documentElement.dataset.novaWallpaperReady}},[enabled,poster])
 if(!isAppearanceAccount(scope)||!enabled||!record||!poster)return null
 return <div className="nova-local-wallpaper" aria-hidden="true" data-wallpaper-kind={record.kind} style={{opacity:record.opacity}}><img src={poster} alt="" style={{objectFit:record.fit}}/>
  {play&&videoUrl?<video ref={videoRef} src={videoUrl} muted loop autoPlay playsInline preload="metadata" onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onError={()=>setPlaying(false)} style={{objectFit:record.fit,visibility:playing?'visible':'hidden'}}/>:null}</div>
}
