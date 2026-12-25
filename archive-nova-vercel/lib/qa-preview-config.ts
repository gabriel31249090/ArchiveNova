// Dedicated protected QA branch. The QA URL is a public project endpoint, not a credential.
const QA_ORIGIN='https://oslelydgmdixdpzvpimq.supabase.co'
export const QA_SIGNUP_VERSION='qa-registration-v1'
type Env=Record<string,string|undefined>
function isDedicatedQa(env:Env){
 return env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF==='nova-edges-security'&&env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')===QA_ORIGIN&&env.SUPABASE_URL?.replace(/\/$/,'')===QA_ORIGIN
}
// Decorative ad mockups are never production advertising. Local synthetic
// builds and the isolated QA preview may opt in explicitly.
export function qaAdPreviewEnabled(env:Env){
 if(env.NOVA_QA_AD_PREVIEW!=='true')return false
 if(isDedicatedQa(env))return true
 if(env.VERCEL_ENV||env.VERCEL_GIT_COMMIT_REF)return false
 try{return ['127.0.0.1','localhost','[::1]'].includes(new URL(env.NEXT_PUBLIC_SUPABASE_URL||'').hostname)}catch{return false}
}
// The QA owner's write-only credential is injected under its own name. Never
// use it outside the exact protected QA preview, or fall back to a production
// credential if the dedicated QA configuration is missing or invalid.
export function resolveAdminSecret(env:Env){
 if(env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF==='nova-edges-security'){
  return isDedicatedQa(env)?env.archive_nova_qa:undefined
 }
 return env.SUPABASE_SECRET_KEY
}
export function qaSignupTestEnabled(env:Env){
 return isDedicatedQa(env)&&env.NOVA_QA_SIGNUP_TEST==='true'&&env.NOVA_LEGAL_DRAFT_PREVIEW==='true'&&env.NOVA_LEGAL_APPROVED==='false'&&env.NOVA_QUEUE_ENABLED==='true'&&env.NOVA_SIGNUP_ENABLED==='true'&&env.NEXT_PUBLIC_NOVA_SIGNUP_ENABLED==='true'&&env.NOVA_LEGAL_VERSION===QA_SIGNUP_VERSION&&env.NEXT_PUBLIC_NOVA_LEGAL_VERSION===QA_SIGNUP_VERSION
}
export function validateQaPreviewConfig(env:Env){
 const testing=env.NOVA_QA_SIGNUP_TEST==='true'
 if(testing&&!qaSignupTestEnabled(env))throw new Error('QA registration fixture requires its dedicated isolated preview and exact test-only flags.')
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='nova-edges-security')return
 if(!isDedicatedQa(env))throw new Error('Archive Nova security preview requires the isolated QA database.')
 if((!testing&&(env.NOVA_QUEUE_ENABLED!=='false'||env.NOVA_SIGNUP_ENABLED!=='false'||env.NEXT_PUBLIC_NOVA_SIGNUP_ENABLED!=='false'))||env.NOVA_LEGAL_APPROVED!=='false'||env.NOVA_RECOVERY_ENABLED!=='false'||env.NEXT_PUBLIC_NOVA_RECOVERY_ENABLED!=='false'||env.NOVA_LEGAL_REACCEPT_ENABLED==='true'||env.NOVA_PRIVACY_REQUESTS_ENABLED==='true'||env.NEXT_PUBLIC_NOVA_PRIVATE_POST_MEDIA==='true'||env.NOVA_QUEUE_REQUIRE_CHALLENGE==='true'){
  throw new Error('Archive Nova QA preview features must remain disabled until hosted E2E validation is approved.')
 }
}
