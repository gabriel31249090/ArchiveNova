import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url),{chromium}=require('playwright')
const root=fileURLToPath(new URL('../../',import.meta.url)),origin='http://127.0.0.1:3100',db='http://127.0.0.1:3101'
const work='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',chapter='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const viewer='cccccccc-cccc-4ccc-accc-cccccccccccc',user={id:viewer,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}
const claims={sub:viewer,aud:'authenticated',role:'authenticated',session_id:'dddddddd-dddd-4ddd-addd-dddddddddddd',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-signature'].join('.')
let calls=[],mode='ok',checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 let raw='';for await(const chunk of req)raw+=chunk
 res.setHeader('content-type','application/json')
 const path=new URL(req.url,db).pathname
 if(path==='/auth/v1/verify'){res.end(JSON.stringify({access_token:token,refresh_token:'qa-refresh',expires_in:3600,token_type:'bearer',user}));return}
 if(path==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(path==='/rest/v1/rpc/nova_record_read_hit'){
  calls.push(JSON.parse(raw))
  if(mode==='error'){res.statusCode=500;res.end(JSON.stringify({message:'PRIVATE_QA_DB_ERROR'}));return}
  res.end(mode==='deny'?'false':'true');return
 }
 res.end('[]')
})
await new Promise(ok=>stub.listen(3101,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',SUPABASE_URL:db,SUPABASE_SECRET_KEY:'synthetic-server-only-key',HIT_HASH_SALT:'synthetic-qa-salt-for-test-only',VERCEL:'0',NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
let browser
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 const route='/api/works/'+work+'/hit',chapRoute='/api/works/'+work+'/chapters/'+chapter+'/hit'
 const post=(path,headers={})=>fetch(origin+path,{method:'POST',headers:{origin,...headers}})
 let r=await post('/api/works/not-a-uuid/hit');eq(r.status,400);eq(calls.length,0)
 r=await post(route,{origin:'https://example.invalid'});eq(r.status,403);eq(calls.length,0)
 r=await post(route,{'sec-fetch-site':'cross-site'});eq(r.status,403);eq(calls.length,0)
 r=await post(route,{'x-forwarded-for':'192.0.2.4','user-agent':'QA browser','referer':origin+'/works/'+work,'x-viewer-id':viewer})
 eq(r.status,204);eq(await r.text(),'');eq(r.headers.get('cache-control'),'private, no-store')
 eq(calls.length,1);eq(calls[0].viewer_id,null);eq(calls[0].target_chapter,null);eq(calls[0].target_work,work);eq(calls[0].referrer_source,'Archive Nova')
 eq(/^[a-f0-9]{64}$/.test(calls[0].network_key),true);eq(/^[a-f0-9]{64}$/.test(calls[0].visitor_key),true)
 r=await post(chapRoute,{'x-forwarded-for':'203.0.113.99','user-agent':'QA browser','referer':'https://example.invalid/private/path?secret=hidden'})
 eq(r.status,204);eq(calls[1].target_chapter,chapter);eq(calls[1].network_key,calls[0].network_key);eq(calls[1].visitor_key,calls[0].visitor_key);eq(calls[1].referrer_source,'example.invalid')
 const cb=await fetch(origin+'/auth/confirm?type=signup&token_hash=qa',{redirect:'manual'});eq(cb.status,307)
 const jar=cb.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');eq(jar.includes('sb-'),true)
 r=await post(chapRoute,{cookie:jar});eq(r.status,204);eq(calls.at(-1).viewer_id,viewer)
 mode='deny';r=await post(chapRoute);eq(r.status,204);eq(await r.text(),'')
 mode='error';r=await post(chapRoute);eq(r.status,204);eq(await r.text(),'');eq(r.headers.get('cache-control'),'private, no-store')
 mode='ok'
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
 const context=await browser.newContext({viewport:{width:1000,height:760},serviceWorkers:'block'})
 const fixtureWork={id:work,creator_id:viewer,title:'QA reader',summary:'QA fixture',rating:'GENERAL',visibility:'PUBLIC',status:'ONGOING',author_username:'qa',author_display_name:'QA',fandoms:[],tags:[],series:[],published_at:'2026-01-01'}
 const fixtureChapter={id:chapter,work_id:work,chapter_number:1,title:'QA chapter',content:'<p>QA visible reader fixture</p>',status:'PUBLISHED',word_count:4}
 await context.route(db+'/**',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(route.request().url().includes('/rpc/get_work_detail')?{work:fixtureWork,chapters:[fixtureChapter]}:[])}))
 const page=await context.newPage(),hitPaths=[]
 page.on('request',req=>{if(req.url().startsWith(origin+'/api/works/')&&req.url().endsWith('/hit'))hitPaths.push(new URL(req.url()).pathname)})
 const count=calls.length
 await page.goto(origin+'/works/'+work)
 await page.getByText('QA visible reader fixture',{exact:true}).waitFor({timeout:15000})
 await page.waitForResponse(res=>res.url()===origin+chapRoute&&res.status()===204,{timeout:10000}).catch(async()=>{if(calls.length===count)throw Error('chapter analytics missing')})
 eq(hitPaths.includes(chapRoute),true);eq(hitPaths.includes(route),false)
 eq(calls.length,count+1);eq(calls.at(-1).target_chapter,chapter)
 await context.close()
 console.log('Read hit API and reader assertions:',checks)
}finally{await browser?.close();app.kill();stub.close()}
