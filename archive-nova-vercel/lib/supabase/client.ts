import { createBrowserClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'

let browserClient: SupabaseClient | undefined
// Deduplicate only concurrent verification calls, never cache a user identity.
const inFlightUsers=new WeakMap<SupabaseClient,ReturnType<SupabaseClient['auth']['getUser']>>()
export function getVerifiedBrowserUser(client:SupabaseClient){
  const current=inFlightUsers.get(client)
  if(current)return current
  const lookup=client.auth.getUser()
  inFlightUsers.set(client,lookup)
  const release=()=>{if(inFlightUsers.get(client)===lookup)inFlightUsers.delete(client)}
  void lookup.then(release,release)
  return lookup
}

export function createClient(): SupabaseClient {
  if (!browserClient) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

    if (!url || !key) {
      throw new Error('Supabase não configurado. Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.')
    }

    browserClient = createBrowserClient(url, key) as SupabaseClient
    const client=browserClient
    // A changed session must never reuse an older verification promise.
    if(typeof window!=='undefined')client.auth.onAuthStateChange(event=>{
      if(event!=='INITIAL_SESSION')inFlightUsers.delete(client)
    })
  }

  return browserClient
}
