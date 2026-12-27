import 'server-only'
import {createClient as createPublicClient} from '@supabase/supabase-js'
import {createClient} from '@/lib/supabase/server'
import {createAdminClient} from '@/lib/supabase/admin'
import {parsePartnerNotice} from '@/lib/partner-notice'
import {parseArtState,publicArt,artId,type ArtInfo} from './nova-landing-art'

export const artEnabled=()=>process.env.NOVA_LANDING_ART_ENABLED==='true'
export async function readCurrentPublicNotice(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 if(!url||!key)return null
 const client=createPublicClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
 const {data,error}=await client.rpc('public_get_partner_notice').abortSignal(AbortSignal.timeout(2500))
 return error?null:parsePartnerNotice(data)
}
export async function readArt(includeBytes=false){
 if(!artEnabled())return null
 const client=createAdminClient(AbortSignal.timeout(4000));if(!client)return null
 const {data,error}=await client.rpc('nova_landing_art_read',{include_bytes:includeBytes})
 return error?null:parseArtState(data)
}
export async function readPublicArt(notice:Awaited<ReturnType<typeof readCurrentPublicNotice>>):Promise<ArtInfo|null>{
 if(!notice||!artEnabled())return null
 try{return publicArt(await readArt(),notice)}catch{return null}
}
export async function verifiedArtAdmin(){
 const client=await createClient(),auth=await client.auth.getUser(),id=auth.data.user?.id
 if(auth.error||!artId(id))return null
 const {data,error}=await client.rpc('is_admin')
 return !error&&data===true?id:null
}
