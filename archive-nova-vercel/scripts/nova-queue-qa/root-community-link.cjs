/** Compiled local UI fixture. Root navigation is intercepted; no external account or invitation is used. */
const {chromium}=require('playwright')
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict')
const {mkdirSync}=require('node:fs')
const root=require('node:path').resolve(__dirname,'../..'), origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
const invite='https://rootapp.gg/ADNQAZLMigqxWBVOItKl-g'
const version=require(root+'/package.json').version
const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const user={id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const session={access_token:token,refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user}
const cookie='base64-'+Buffer.from(JSON.stringify(session)).toString('base64url')
const stub=createServer((req,res)=>{
 const p=new URL(req.url,db).pathname
 const actor=(req.headers.authorization||'').includes(token)
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user):send(401,{message:'No test account'})
 if(p.endsWith('/platform_stats'))return send(200,{works:4,users:3,words:1250,fandoms:2})
 if(/home/.test(p))return send(200,{viewer:{authenticated:actor},stats:{works:4,users:3,words:1250,fandoms:2}})
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
let browser,app,checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const test=async()=>{
 await new Promise((ok,fail)=>stub.once('error',fail).listen(3119,'127.0.0.1',ok))
 app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
 const screenshots=process.env.NOVA_QA_SCREENSHOTS
 if(screenshots)mkdirSync(screenshots,{recursive:true})
 for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
  for(const route of ['/','/home']){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme})
   if(route==='/home')await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   let invites=0,unexpected=0
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(r.request().url()===invite){invites++;return r.fulfill({status:200,contentType:'text/html',body:'<title>Local synthetic invitation navigation</title>'})}if([origin,db].includes(u.origin)||['blob:','data:'].includes(u.protocol))return r.continue();unexpected++;return r.abort()})
   const p=await ctx.newPage();await p.goto(origin+route)
   const link=p.getByRole('link',{name:'Entre para o nosso servidor do Root (abre em nova aba)',exact:true})
   await link.waitFor()
   eq(await link.count(),1);eq(await link.getAttribute('href'),invite);eq(await link.getAttribute('target'),'_blank');eq(await link.getAttribute('rel'),'noopener noreferrer')
   const box=await link.boundingBox();assert(box && box.x>=0 && box.x+box.width<=width+1,'button is outside viewport');checks++;assert(box.height>=40,'button too short for touch');checks++
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true)
   eq(invites,0)
   if(route==='/'){const footer=p.getByRole('link',{name:'Comunidade no Root (abre em nova aba)',exact:true});eq(await footer.getAttribute('href'),invite);eq(await footer.getAttribute('rel'),'noopener noreferrer');eq(await p.locator('div.landing-kicker').textContent().then(t=>t.trim()),'Archive Nova v'+version);eq(await p.locator('.landing-cta > div > span').first().textContent(),'ARCHIVE NOVA · V'+version)}
   await link.scrollIntoViewIfNeeded(); if(screenshots)await p.screenshot({path:screenshots+'/'+(route==='/'?'landing':'home')+'-'+width+'-'+theme+'.png'})
   await link.focus();eq(await link.evaluate(e=>document.activeElement===e),true)
   const popupPromise=ctx.waitForEvent('page');await link.press('Enter');const popup=await popupPromise;await popup.waitForLoadState('domcontentloaded');eq(popup.url(),invite);eq(invites,1);eq(p.url(),origin+route);eq(await popup.evaluate(()=>window.opener===null),true)
   console.log(route,width,theme,'OK; mocked navigation only, blocked unrelated external requests:',unexpected)
   await ctx.close()
  }
 }
 console.log('PASS',checks,'checks')
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();app?.kill();stub.closeAllConnections();stub.close()})
