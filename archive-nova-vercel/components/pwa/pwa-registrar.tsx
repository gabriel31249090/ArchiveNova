'use client'
import { useEffect } from 'react'
import { offlineStorage, purgeLegacyOfflineWorks } from '@/lib/offline-work'
export function PwaRegistrar(){
  useEffect(()=>{
    try { purgeLegacyOfflineWorks(offlineStorage()) } catch {}
    // Delete the obsolete cache that was manually opened by the old reader.
    if ('caches' in window) void window.caches.delete('archive-nova-v4-5-public-v1').catch(()=>undefined)
    if(!('serviceWorker' in navigator))return
    const register=()=>navigator.serviceWorker.register('/sw.js').catch(()=>undefined)
    if(document.readyState==='complete')void register()
    else window.addEventListener('load',register,{once:true})
  },[])
  return null
}
