// Actual local link navigation from legacy auth entry; no real account.
const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),{mkdirSync,writeFileSync}=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../..'),port=3108,backend='http://127.0.0.1:3119',out=process.env.NOVA_QA_SCREENSHOTS
if(!out)throw Error('Set local output directory')
const stub=createServer((req,res)=>{res.writeHead(req.url?.includes('/auth/v1/user')?401:200,{'content-type':'application/json'});res.end(req.url?.includes('/platform_stats')?'{"works":0,"users":0,"words":0}':'[]')})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const destinations=[['Início','/home'],['Feed','/feed'],['Posts','/posts'],['Creator Studio','/dashboard'],['Notificações','/notifications'],['FAQ','/faq']]
async function main(){
 let browser,app,fixture,checks=0;const rows=[]
 const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
 try{
  mkdirSync(out,{recursive:true});await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:'+port)).ok)break}catch{}await sleep(250)}
  fixture=await engine.fixture(port);browser=await engine.launch()
  for(const theme of ['light','dark'])for(const [label,dest] of destinations){
   const ctx=await browser.newContext({...fixture.context,viewport:{width:1366,height:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
   await engine.isolateMockNetwork(ctx)
   await ctx.addInitScript(t=>localStorage.setItem('archiveNovaTheme',t),theme)
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===fixture.origin)return r.continue();if(u.hostname==='127.0.0.1'&&u.port==='3119')return r.fulfill({status:u.pathname.endsWith('/auth/v1/user')?401:200,headers:{'access-control-allow-origin':fixture.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'},contentType:'application/json',body:u.pathname.endsWith('/auth/v1/user')?'{}':'[]'});return r.abort()})
   const p=await ctx.newPage(),errors=[],failed=[],rsc=[]
   p.on('pageerror',e=>errors.push(e.message.slice(0,240)))
   p.on('requestfailed',r=>failed.push({path:new URL(r.url()).pathname,isRsc:new URL(r.url()).searchParams.has('_rsc'),error:r.failure()?.errorText}))
   p.on('response',r=>{if(new URL(r.url()).searchParams.has('_rsc'))rsc.push({path:new URL(r.url()).pathname,status:r.status()})})
   await p.goto(fixture.origin+'/explore?auth=login',{waitUntil:'domcontentloaded'})
   await p.getByRole('button',{name:'Fechar',exact:true}).click();const link=p.getByRole('link',{name:label,exact:true}).first();await link.waitFor()
   await p.waitForTimeout(700);const beforeClickRsc=rsc.length,beforeClickFailed=failed.length,clickStart=performance.now()
   await link.click()
   await p.waitForURL(url=>url.pathname===dest,{timeout:15000});await p.locator('body').waitFor({state:'visible'});const clickMs=Math.round(performance.now()-clickStart);await p.waitForTimeout(900)
   const state=await p.evaluate(()=>({theme:document.documentElement.dataset.theme,scroll:document.documentElement.scrollWidth,width:innerWidth,text:document.body.innerText.trim().length}))
   eq(state.theme,theme);eq(state.scroll<=state.width+1,true);eq(state.text>0,true)
   if(process.env.NOVA_QA_EXPECT_NO_PREFETCH==='1'){eq(beforeClickRsc,0);eq(errors.length,0);eq(failed.length,0)}
   const file=engine.name+'-'+theme+'-'+dest.slice(1)+'.png';await p.screenshot({path:path.join(out,file),animations:'disabled'})
   rows.push({theme,destination:dest,actualPath:new URL(p.url()).pathname,state,errors,failed,rsc,beforeClickRsc,beforeClickFailed,clickMs,file});console.log(JSON.stringify({theme,dest,errors:errors.length,failed:failed.length,rsc:rsc.length,beforeClickRsc,clickMs}))
   await ctx.close()
  }
  writeFileSync(path.join(out,'legacy-navigation.json'),JSON.stringify({engine:engine.name,scope:'local signed-out actual link navigation with mock backend',checks,rows},null,2))
  console.log('Legacy actual-link checks:',checks)
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
