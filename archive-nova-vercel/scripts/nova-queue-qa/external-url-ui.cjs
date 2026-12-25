const {chromium}=require('playwright'),{spawn}=require('child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3102',dbOrigin='http://127.0.0.1:3101'
let safe=false,checks=0
const check=x=>{assert.ok(x);checks++}
const localAddress='http://127.0.0.1:55442/private-test'
const profile={id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',username:'synthetic_qa',display_name:'QA Profile',bio:'QA fixture',role:'USER',created_at:'2026-01-01T00:00:00Z'}
const stub=createServer((req,res)=>{
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(req.url.includes('/rpc/get_public_profile')){
  res.end(JSON.stringify({profile:{...profile,avatar_url:safe?'https://example.invalid/avatar.png':localAddress,banner_url:safe?'https://example.invalid/banner.png':localAddress,website_url:safe?'https://example.invalid/site':'javascript:window.__qaXss=1'},stats:{works:0,words:0,hits:0,kudos:0,followers:0},viewer:{is_self:false,following:false,blocked:false},works:[],series:[],collections:[]}));return
 }
 if(req.url.includes('/rest/v1/community_posts')){
  res.end(JSON.stringify([{id:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',body:'Synthetic post',image_urls:[safe?'https://example.invalid/post.png':localAddress],likes_count:0,comments_count:0,created_at:'2026-01-01T00:00:00Z'}]));return
 }
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3101,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:dbOrigin,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest'},stdio:'inherit'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const page=await browser.newPage({viewport:{width:390,height:844}})
  let bad=0
  page.on('request',r=>{if(r.url().startsWith(localAddress))bad++})
  await page.route('https://example.invalid/**',r=>r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64')}))
  await page.goto(origin+'/users/synthetic_qa')
  await page.getByRole('heading',{name:'QA Profile'}).waitFor({timeout:15000})
  await page.getByText('Synthetic post',{exact:true}).waitFor()
  check(bad===0);check(await page.locator('a[href^="javascript:"],img[src^="http://127.0.0.1:55442"]').count()===0)
  check(await page.getByRole('link',{name:'Site',exact:true}).count()===0)
  check(await page.locator('.profile-posts img').count()===0)
  check(await page.evaluate(()=>window.__qaXss)===undefined)
  safe=true;await page.reload()
  await page.getByRole('heading',{name:'QA Profile'}).waitFor()
  await page.getByText('Synthetic post',{exact:true}).waitFor()
  check(await page.getByRole('link',{name:'Site',exact:true}).getAttribute('href')==='https://example.invalid/site')
  check(await page.locator('.profile-avatar-large img').count()===1)
  check(await page.locator('.profile-posts img').count()===1)
  console.log('External URL actual UI assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
