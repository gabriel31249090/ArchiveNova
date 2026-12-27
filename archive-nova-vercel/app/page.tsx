import { createClient } from '@supabase/supabase-js'
import { readPublicArt } from '@/lib/nova-landing-art-server'
import { LandingPage } from '@/components/landing/landing-page'
import { parsePartnerNotice, type PartnerNotice } from '@/lib/partner-notice'

// The notice is fetched from the published database record on every landing
// request so administrator-approved changes appear on the next load.
export const dynamic = 'force-dynamic'

export default async function HomePage() {
  let notice: PartnerNotice | null = null
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (url && key) {
    try {
      const client = createClient(url, key, { auth: { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false } })
      const { data, error } = await client.rpc('public_get_partner_notice').abortSignal(AbortSignal.timeout(2500))
      if (!error) notice = parsePartnerNotice(data)
    } catch {
      // A missing or unavailable record never falls back to a hard-coded ad.
    }
  }
  return <LandingPage notice={notice} noticeArt={await readPublicArt(notice)} />
}
