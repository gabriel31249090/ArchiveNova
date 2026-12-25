import assert from 'node:assert/strict'
import {qaAdPreviewEnabled} from '../../lib/qa-preview-config.ts'
const qa={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'nova-edges-security',NEXT_PUBLIC_SUPABASE_URL:'https://oslelydgmdixdpzvpimq.supabase.co',SUPABASE_URL:'https://oslelydgmdixdpzvpimq.supabase.co',NOVA_QA_AD_PREVIEW:'true'}
const local={NOVA_QA_AD_PREVIEW:'true',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:3139'}
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
eq(qaAdPreviewEnabled(qa),true);eq(qaAdPreviewEnabled(local),true)
for(const [key,value] of Object.entries({NOVA_QA_AD_PREVIEW:'false',VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',NEXT_PUBLIC_SUPABASE_URL:'https://invalid.example',SUPABASE_URL:'https://invalid.example'}))eq(qaAdPreviewEnabled({...qa,[key]:value}),false)
for(const overrides of [{NOVA_QA_AD_PREVIEW:undefined},{NEXT_PUBLIC_SUPABASE_URL:'https://real.example'},{NEXT_PUBLIC_SUPABASE_URL:'not-a-url'},{VERCEL_ENV:'preview'},{VERCEL_ENV:'production'},{VERCEL_GIT_COMMIT_REF:'main'}])eq(qaAdPreviewEnabled({...local,...overrides}),false)
eq(qaAdPreviewEnabled({NEXT_PUBLIC_NOVA_AD_PREVIEW_ENABLED:'true',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:3139'}),false)
console.log('PASS',checks,'QA-only ad flag checks')
