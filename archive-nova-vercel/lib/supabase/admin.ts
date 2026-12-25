import { createClient } from '@supabase/supabase-js'
import { resolveAdminSecret } from '@/lib/qa-preview-config'

export function createAdminClient(deadline?: AbortSignal) {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const secret = resolveAdminSecret(process.env)

  if (!url || !secret) return null

  return createClient(url, secret, {
    // Optional whole-operation deadline for bounded server maintenance.
    // Storage remove does not expose an abort parameter, so configure its
    // transport fetch here; preserve any SDK-supplied signal as well.
    ...(deadline?{global:{fetch:(input:RequestInfo|URL,init?:RequestInit)=>fetch(input,{...init,
      signal:init?.signal?AbortSignal.any([deadline,init.signal]):deadline,
    })}}:{}),
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  })
}
