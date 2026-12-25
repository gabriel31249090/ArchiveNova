'use client'

import { safeExternalUrl } from '@/lib/safe-external-url'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { AdCampaign } from '@/lib/types'
import { NovaContextVisitor } from '@/components/shared/nova-context-visitor'

export function SponsoredCard({ placement = 'FEED', compact = false }: { placement?: AdCampaign['placement']; compact?: boolean }) {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const [ad, setAd] = useState<AdCampaign | null>(null)
  const cardRef = useRef<HTMLElement|null>(null)
  const tracked = useRef(new Set<string>())
  const clicked = useRef(new Set<string>())

  useEffect(() => {
    if (!supabase) return
    setAd(null)
    let active = true
    void supabase.rpc('get_active_ad', { placement_name: placement }).then(({ data }) => {
      if (!active || !data || typeof data !== 'object') return
      const row = data as Record<string, unknown>
      if (!row.id) return
      setAd({
        id: String(row.id), advertiser_name: String(row.advertiser_name || ''), title: String(row.title || ''), body: String(row.body || ''),
        image_url: row.image_url ? String(row.image_url) : null, target_url: String(row.target_url || '#'), placement: String(row.placement || placement) as AdCampaign['placement'],
        status: String(row.status || 'ACTIVE') as AdCampaign['status'], impressions: Number(row.impressions || 0), clicks: Number(row.clicks || 0),
      })
    })
    return () => { active = false }
  }, [placement, supabase])

  const safeTarget=safeExternalUrl(ad?.target_url),safeImage=safeExternalUrl(ad?.image_url)
  // The endpoint counts only eligible, bounded, deduplicated events. No new
  // cookie, third-party tracking script or user ID is used.
  function sendMetric(id:string,event:'IMPRESSION'|'CLICK') {
    void fetch(`/api/ads/${encodeURIComponent(id)}/event`,{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({event}),keepalive:true}).catch(()=>undefined)
  }
  useEffect(() => {
    if(!ad||ad.placement!==placement||!safeTarget||!cardRef.current||tracked.current.has(ad.id)||typeof IntersectionObserver==='undefined')return
    let visible=false
    const report=()=>{
      if(!visible||document.visibilityState!=='visible'||tracked.current.has(ad.id))return
      tracked.current.add(ad.id);sendMetric(ad.id,'IMPRESSION')
    }
    const observer=new IntersectionObserver(entries=>{
      visible=entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>=0.5)
      report()
    },{threshold:[0.5]})
    observer.observe(cardRef.current)
    document.addEventListener('visibilitychange',report)
    return()=>{observer.disconnect();document.removeEventListener('visibilitychange',report)}
  },[ad,safeTarget,placement])

  if (!ad||ad.placement!==placement||!safeTarget) return null
  function click() {
    if(!ad||clicked.current.has(ad.id))return
    clicked.current.add(ad.id);sendMetric(ad.id,'CLICK')
  }

  return (
    <aside ref={cardRef} className={`sponsored-card ${compact ? 'compact' : ''}`} aria-label="Publicidade">
      <div className="sponsored-label"><span>Patrocinado</span><small>Publicidade</small><NovaContextVisitor kind="sponsor" key={ad.id}/></div>
      <a href={safeTarget} target="_blank" rel="sponsored noopener noreferrer" onClick={click}>
        {safeImage ? <img src={safeImage} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" /> : <div className="sponsored-art">✦</div>}
        <div className="sponsored-copy"><span>{ad.advertiser_name}</span><h3>{ad.title}</h3>{ad.body ? <p>{ad.body}</p> : null}<b>Saiba mais →</b></div>
      </a>
    </aside>
  )
}
