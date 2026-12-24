// Fail closed if the dedicated Archive Nova development branch is built by Vercel
// without its isolated QA database configuration. Production and other branches
// are not modified. The QA URL is a public project endpoint, not a credential.
const QA_ORIGIN='https://oslelydgmdixdpzvpimq.supabase.co'
export function validateQaPreviewConfig(env:Record<string,string|undefined>){
 if(env.VERCEL_ENV!=='preview'||env.VERCEL_GIT_COMMIT_REF!=='nova-edges-security')return
 if(env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')!==QA_ORIGIN||env.SUPABASE_URL?.replace(/\/$/,'')!==QA_ORIGIN){
  throw new Error('Archive Nova security preview requires the isolated QA database.')
 }
 if(env.NOVA_QUEUE_ENABLED!=='false'||env.NOVA_SIGNUP_ENABLED!=='false'||env.NEXT_PUBLIC_NOVA_SIGNUP_ENABLED!=='false'||env.NOVA_LEGAL_APPROVED!=='false'||env.NOVA_RECOVERY_ENABLED!=='false'||env.NEXT_PUBLIC_NOVA_RECOVERY_ENABLED!=='false'||env.NOVA_LEGAL_REACCEPT_ENABLED==='true'||env.NOVA_PRIVACY_REQUESTS_ENABLED==='true'||env.NEXT_PUBLIC_NOVA_PRIVATE_POST_MEDIA==='true'||env.NOVA_QUEUE_REQUIRE_CHALLENGE==='true'){
  throw new Error('Archive Nova QA preview features must remain disabled until hosted E2E validation is approved.')
 }
}
