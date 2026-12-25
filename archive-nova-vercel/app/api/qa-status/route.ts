import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { validateQaPreviewConfig, qaSignupTestEnabled } from '@/lib/qa-preview-config'
import { markPrivate } from '@/lib/session-cache'

export const runtime='nodejs'
export const dynamic='force-dynamic'
function reply(value:object,status=200){
 const response=NextResponse.json(value,{status})
 markPrivate(response.headers)
 return response
}

// Probe the isolated protected preview only. Never reach production or disclose keys.
export async function GET(){
 if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='nova-edges-security')return reply({state:'not_found'},404)
 try{
   validateQaPreviewConfig(process.env)
   const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
   if(!url||!key)return reply({state:'unconfigured'},503)
   const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
   const {error}=await client.from('public_work_cards').select('id').limit(1)
   if(error)return reply({state:'qa_connection_failed'},503)
   return reply({state:'qa_connected',isolated:true,signupEnabled:qaSignupTestEnabled(process.env),recoveryEnabled:false})
 }catch{return reply({state:'qa_unavailable'},503)}
}
