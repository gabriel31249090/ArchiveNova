import assert from 'node:assert/strict'
import {validateQaPreviewConfig,qaSignupTestEnabled,QA_SIGNUP_VERSION} from '../../lib/qa-preview-config.ts'
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'nova-edges-security',NEXT_PUBLIC_SUPABASE_URL:'https://oslelydgmdixdpzvpimq.supabase.co',SUPABASE_URL:'https://oslelydgmdixdpzvpimq.supabase.co',NOVA_QUEUE_ENABLED:'false',NOVA_SIGNUP_ENABLED:'false',NEXT_PUBLIC_NOVA_SIGNUP_ENABLED:'false',NOVA_LEGAL_APPROVED:'false',NOVA_RECOVERY_ENABLED:'false',NEXT_PUBLIC_NOVA_RECOVERY_ENABLED:'false'}
assert.doesNotThrow(()=>validateQaPreviewConfig(env))
assert.doesNotThrow(()=>validateQaPreviewConfig({...env,VERCEL_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://different.invalid'}))
assert.doesNotThrow(()=>validateQaPreviewConfig({...env,VERCEL_GIT_COMMIT_REF:'test-other'}))
for(const key of ['NEXT_PUBLIC_SUPABASE_URL','SUPABASE_URL'])assert.throws(()=>validateQaPreviewConfig({...env,[key]:'https://different.invalid'}),/isolated QA/)
for(const key of ['NOVA_QUEUE_ENABLED','NOVA_SIGNUP_ENABLED','NEXT_PUBLIC_NOVA_SIGNUP_ENABLED','NOVA_LEGAL_APPROVED','NOVA_RECOVERY_ENABLED','NEXT_PUBLIC_NOVA_RECOVERY_ENABLED','NOVA_LEGAL_REACCEPT_ENABLED','NOVA_PRIVACY_REQUESTS_ENABLED','NEXT_PUBLIC_NOVA_PRIVATE_POST_MEDIA','NOVA_QUEUE_REQUIRE_CHALLENGE'])assert.throws(()=>validateQaPreviewConfig({...env,[key]:'true'}),/remain disabled/)
const test={...env,NOVA_QA_SIGNUP_TEST:'true',NOVA_LEGAL_DRAFT_PREVIEW:'true',NOVA_QUEUE_ENABLED:'true',NOVA_SIGNUP_ENABLED:'true',NEXT_PUBLIC_NOVA_SIGNUP_ENABLED:'true',NOVA_LEGAL_VERSION:QA_SIGNUP_VERSION,NEXT_PUBLIC_NOVA_LEGAL_VERSION:QA_SIGNUP_VERSION}
assert.equal(qaSignupTestEnabled(test),true)
assert.doesNotThrow(()=>validateQaPreviewConfig(test))
assert.equal(qaSignupTestEnabled(env),false)
for(const [key,value] of Object.entries({VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',NEXT_PUBLIC_SUPABASE_URL:'https://different.invalid',SUPABASE_URL:'https://different.invalid',NOVA_LEGAL_DRAFT_PREVIEW:'false',NOVA_LEGAL_APPROVED:'true',NOVA_QUEUE_ENABLED:'false',NOVA_SIGNUP_ENABLED:'false',NEXT_PUBLIC_NOVA_SIGNUP_ENABLED:'false',NOVA_LEGAL_VERSION:'real-document',NEXT_PUBLIC_NOVA_LEGAL_VERSION:'real-document'})){
 const wrong={...test,[key]:value};assert.equal(qaSignupTestEnabled(wrong),false);assert.throws(()=>validateQaPreviewConfig(wrong),/fixture requires/)
}
assert.throws(()=>validateQaPreviewConfig({...test,NOVA_RECOVERY_ENABLED:'true'}),/remain disabled/)
console.log('QA preview isolation assertions: 41')
