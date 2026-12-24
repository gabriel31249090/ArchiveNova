import assert from 'node:assert/strict'
process.env.NEXT_PUBLIC_SUPABASE_URL='https://qa.invalid'
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='synthetic-public-key'
const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const valid={id,title:'Synthetic public work',summary:'QA only',language:'pt-BR',visibility:'PUBLIC',status:'ONGOING',published_at:'2026-12-24T00:00:00Z',author_username:'qa',author_display_name:'QA',fandoms:['Synthetic'],tags:[]}
let response=valid, requests=[], checks=0
globalThis.fetch=async(url,init)=>{
  requests.push({url:new URL(url),init})
  return new Response(JSON.stringify(response===null?[]:[response]),{headers:{'Content-Type':'application/json'}})
}
const {getPublicWorkSeo}=await import('../../lib/seo-public.ts')
const eq=(a,b)=>{assert.equal(a,b);checks++}
let result=await getPublicWorkSeo(id)
eq(result?.title,valid.title)
const req=requests.at(-1).url
eq(req.pathname,'/rest/v1/public_work_cards')
eq(req.searchParams.get('visibility'),'eq.PUBLIC')
eq(req.searchParams.get('status'),'in.(ONGOING,COMPLETE,HIATUS)')
eq(req.searchParams.get('published_at'),'not.is.null')
eq(req.searchParams.get('id'),'eq.'+id)
eq(req.searchParams.get('select').includes('content'),false)
eq(req.searchParams.get('select').includes('*'),false)
for(const patch of [{visibility:null},{visibility:'PRIVATE'},{visibility:'UNLISTED'},{status:'DRAFT'},{status:null},{published_at:null},{published_at:'invalid'},{id:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'},{title:null}]){
 response={...valid,...patch}
 eq(await getPublicWorkSeo(id),null)
}
response=null
eq(await getPublicWorkSeo(id),null)
const requestCount=requests.length
eq(await getPublicWorkSeo('garbage'),null)
eq(requests.length,requestCount)
console.log('SEO metadata assertions:',checks)
