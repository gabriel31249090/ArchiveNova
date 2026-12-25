import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url),{chromium}=require('playwright')
const root=fileURLToPath(new URL('../../',import.meta.url)),origin='http://127.0.0.1:3100',db='http://127.0.0.1:3119'
const campaign='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
let calls=[],mode='ok',adMode='safe',checks=0,direct=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const fixture=Array.from({length:6},(_,i)=>({work:{id:'bbbbbbbb-bbbb-4bbb-abbb-'+String(i+1).padStart(12,'0'),creator_id:'cccccccc-cccc-4ccc-accc-cccccccccccc',title:'História fictícia '+(i+1),summary:'Exemplo fictício para testar o feed.',rating:'GENERAL',visibility:'PUBLIC',status:'ONGOING',author_username:'qa',author_display_name:'QA',fandoms:[],tags:[],chapter_count:1,word_count:100},reason:'Teste de QA'}))
const stub=createServer(async(req,res)=>{
 let body='';for await(const c of req)body+=c
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 const path=new URL(req.url,db).pathname
 if(path.endsWith('/auth/v1/user')){res.statusCode=401;res.end('{"message":"QA anonymous"}');return}
 if(path.endsWith('/discovery_feed')){res.end(JSON.stringify(fixture));return}
 if(path.endsWith('/get_active_ad')){res.end(JSON.stringify({id:campaign,advertiser_name:'QA fictício',title:'Banner de teste',body:'Conteúdo de demonstração',target_url:adMode==='safe'?'https://example.invalid/campaign':'javascript:alert(1)',image_url:null,placement:'FEED',status:'ACTIVE'}));return}
 if(path.endsWith('/track_ad_event')){direct++;res.end('null');return}
 if(path.endsWith('/nova_record_ad_metric')){calls.push(JSON.parse(body));if(mode==='error'){res.statusCode=500;res.end('{"message":"PRIVATE_QA_DB_ERROR"}');return}res.end(mode==='deny'?'false':'true');return}
 res.end('[]')
})
await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',SUPABASE_URL:db,SUPABASE_SECRET_KEY:'synthetic-server-only-key',HIT_HASH_SALT:'synthetic-qa-salt-for-test-only',VERCEL:'0',NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
let browser
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 const route='/api/ads/'+campaign+'/event'
 const post=(path=route,body='{"event":"IMPRESSION"}',headers={})=>fetch(origin+path,{method:'POST',body,headers:{origin,'content-type':'application/json',...headers}})
 let r=await post('/api/ads/no-id/event');eq(r.status,400)
 r=await post(route,undefined,{origin:'https://example.invalid'});eq(r.status,403)
 r=await post(route,undefined,{'sec-fetch-site':'cross-site'});eq(r.status,403)
 r=await post(route,'{"event":"INVALID"}');eq(r.status,400)
 r=await post(route,'x'.repeat(200));eq(r.status,413)
 r=await post(route,undefined,{'content-type':'text/plain'});eq(r.status,415);eq(calls.length,0)
 r=await post(route,'{"event":"IMPRESSION"}',{'x-forwarded-for':'192.0.2.10','user-agent':'QA test'});eq(r.status,204);eq(await r.text(),'');eq(r.headers.get('cache-control'),'private, no-store')
 eq(calls[0].target_ad,campaign);eq(calls[0].event_name,'IMPRESSION');eq(/^[a-f0-9]{64}$/.test(calls[0].network_key),true);eq(Object.keys(calls[0]).sort().join(','),'event_name,network_key,target_ad,visitor_key')
 r=await post(route,'{"event":"CLICK"}',{'x-forwarded-for':'203.0.113.7','user-agent':'QA test'});eq(r.status,204);eq(calls[1].network_key,calls[0].network_key);eq(calls[1].visitor_key,calls[0].visitor_key)
 mode='deny';r=await post();eq(r.status,204);eq(await r.text(),'')
 mode='error';r=await post();eq(r.status,204);eq(await r.text(),'');mode='ok'
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
 for(const width of [390,1366]){
  const ctx=await browser.newContext({viewport:{width,height:660},serviceWorkers:'block',reducedMotion:'reduce'})
  await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
  const page=await ctx.newPage();calls=[];adMode='safe'
  await page.goto(origin+'/feed')
  const ad=page.getByRole('complementary',{name:'Publicidade'});await ad.waitFor()
  if(width===390){await page.waitForTimeout(200);eq(calls.length,0)}
  await ad.scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  eq(calls.filter(x=>x.event_name==='IMPRESSION').length,1)
  eq(await ad.getByText('Patrocinado',{exact:true}).count(),1)
  const link=ad.getByRole('link');eq(await link.getAttribute('rel'),'sponsored noopener noreferrer')
  // Block the new tab's external navigation, but exercise the real click handler.
  await link.click();await page.waitForTimeout(500)
  eq(calls.filter(x=>x.event_name==='CLICK').length,1)
  await page.evaluate(()=>window.scrollTo(0,0));await ad.scrollIntoViewIfNeeded();await page.waitForTimeout(200)
  eq(calls.filter(x=>x.event_name==='IMPRESSION').length,1)
  eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
  if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/sponsored-'+width+'.png'})
  adMode='unsafe';await page.reload();await page.getByText('História fictícia 1',{exact:true}).waitFor();await page.waitForTimeout(250)
  eq(await ad.count(),0);eq(direct,0)
  await ctx.close()
 }
 console.log('Sponsored metrics HTTP and browser checks:',checks)
}finally{await browser?.close();app.kill();stub.close()}
