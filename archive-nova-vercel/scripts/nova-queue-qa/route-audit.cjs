// Local-only screenshot inventory. Does NOT certify authenticated features or real backend.
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),{readdirSync,mkdirSync,writeFileSync,readFileSync}=require('node:fs'),path=require('node:path'),engine=require('./browser-engine.cjs')
const root=path.resolve(__dirname,'../..'),out=process.env.NOVA_QA_SCREENSHOTS
const axe=process.env.NOVA_QA_ACCESSIBILITY==='1'?require('axe-core'):null
if(!out) throw new Error('Specify a local screenshot output directory')
const backend='http://127.0.0.1:3119',port=3108,base='http://127.0.0.1:'+port
const uid='00000000-0000-4000-8000-000000000001'
function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):e.name==='page.tsx'?[path.join(dir,e.name)]:[])}
const pages=walk(path.join(root,'app')).map(f=>'/'+path.relative(path.join(root,'app'),path.dirname(f)).split(path.sep).filter(s=>!s.startsWith('(')).join('/')).sort()
const admin=readFileSync(path.join(root,'components/admin/admin-center.tsx'),'utf8').split('const NAV:')[1].split('function fmt')[0]
const adminSections=[...admin.matchAll(/key: '([a-z]+)'/g)].map(x=>x[1])
if(!adminSections.length)throw new Error('Admin tabs not discovered')
let routes=pages.flatMap(pattern=>pattern.includes('[[...section]]')?['/admin',...adminSections.map(x=>'/admin/'+x)].map(route=>({pattern,route,mode:'admin-gate'})):
 [{pattern,route:pattern.replace(/\[(id|draftId)\]/g,uid).replace(/\[(slug|username|token)\]/g,'qa-fixture-missing'),mode:pattern.includes('[')?'missing-fixture':'anonymous'}])
if(process.env.NOVA_QA_AUTH_VARIANTS==='1')routes.push({pattern:'/explore',route:'/explore?auth=login',mode:'login-modal'},{pattern:'/explore',route:'/explore?auth=register',mode:'signup-modal'})
if(process.env.NOVA_QA_ROUTE_FILTER)routes=routes.filter(r=>new RegExp(process.env.NOVA_QA_ROUTE_FILTER).test(r.route))
if(!routes.length)throw new Error('No routes selected')
const viewports=process.env.NOVA_QA_VIEWPORTS?JSON.parse(process.env.NOVA_QA_VIEWPORTS):[['light',390,844],['dark',1366,900]]
function response(url){if(url.pathname==='/auth/v1/user')return{status:401,data:{code:'session_not_found',message:'Synthetic anonymous session'}}
 if(url.pathname.endsWith('/platform_stats'))return{status:200,data:{works:0,users:0,fandoms:0,words:0}}
 return{status:200,data:[]}
}
const stub=createServer((req,res)=>{const r=response(new URL(req.url,backend));res.writeHead(r.status,{'content-type':'application/json'});res.end(JSON.stringify(r.data))})
;(async()=>{
 let app,browser,fixture;const results=[]
 try{
  mkdirSync(out,{recursive:true})
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:backend,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(port);browser=await engine.launch()
  for(const [theme,width,height] of viewports){
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height},colorScheme:theme,reducedMotion:'reduce',hasTouch:width<768,serviceWorkers:'block'})
   await engine.isolateMockNetwork(ctx)
   await ctx.addInitScript(({theme,palette})=>{localStorage.setItem('archiveNovaTheme',theme);if(palette)localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette,background:'default',effects:'reduced'}))},{theme,palette:process.env.NOVA_QA_PALETTE||''})
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin===fixture.origin)return r.continue()
    if(u.hostname==='127.0.0.1'&&u.port==='3119'){
     const a=response(u);return r.fulfill({status:r.request().method()==='OPTIONS'?200:a.status,headers:{'access-control-allow-origin':fixture.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS'},contentType:'application/json',body:JSON.stringify(a.data)})
    }return r.abort()
   })
   const p=await ctx.newPage();let errors=[];p.on('pageerror',e=>errors.push(e.message.slice(0,180)))
   for(const spec of routes){
    const row={...spec,theme,palette:process.env.NOVA_QA_PALETTE||'classic',width,height,errors:[]};errors=[]
    const slug=spec.route==='/'?'index':spec.route.slice(1).replaceAll('/','--').replace(/[^a-zA-Z0-9-]/g,'-')
    row.screenshot=theme+'-'+width+'-'+slug+'.png'
    try{
     const res=await p.goto(fixture.origin+spec.route,{waitUntil:'domcontentloaded',timeout:15000})
     row.http=res?.status()
     await p.locator('body').waitFor({state:'visible',timeout:5000})
     await p.waitForTimeout(400)
     row.finalPath=new URL(p.url()).pathname
     row.layout=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,actualTheme:document.documentElement.dataset.theme||'unset',background:getComputedStyle(document.body).backgroundColor,title:document.title,headings:[...document.querySelectorAll('h1')].map(x=>x.textContent?.trim()).filter(Boolean).slice(0,3),bodyChars:document.body.innerText.trim().length,overflow:[...document.querySelectorAll('body *')].filter(x=>{const r=x.getBoundingClientRect();return r.width>0&&r.right>innerWidth+4&&getComputedStyle(x).position!=='fixed'}).slice(0,5).map(x=>({tag:x.tagName,cls:typeof x.className==='string'?x.className.slice(0,80):'',right:Math.round(x.getBoundingClientRect().right)}))}))
     row.errors=[...errors]
     if(axe){
       await p.evaluate(axe.source)
       const report=await p.evaluate(async()=>window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}))
       row.accessibility={violations:report.violations.map(v=>({id:v.id,impact:v.impact,help:v.help,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),passes:report.passes.length,incomplete:report.incomplete.map(v=>({id:v.id,nodes:v.nodes.length}))}
     }
     if(process.env.NOVA_QA_SKIP_SCREENSHOTS!=='1')await p.screenshot({path:path.join(out,row.screenshot),animations:'disabled',timeout:8000})
    }catch(e){row.errors.push(e.message.slice(0,300))}
    results.push(row)
    if(axe&&results.length%10===0)console.log('Accessibility views checked:',results.length)
   }
   await ctx.close()
  }
  writeFileSync(path.join(out,'results.json'),JSON.stringify({scope:'compiled local app with anonymous mock backend; dynamic pages use missing fixtures, admin gates only',patterns:pages.length,expandedRoutes:routes.length,axeVersion:axe?.version||null,results},null,2))
  console.log(JSON.stringify({patterns:pages.length,expandedRoutes:routes.length,screens:process.env.NOVA_QA_SKIP_SCREENSHOTS==='1'?0:results.length,accessibility:axe?{viewsWithViolations:results.filter(x=>x.accessibility?.violations.length).length,violationInstances:results.reduce((n,x)=>n+(x.accessibility?.violations.reduce((c,v)=>c+v.nodes.length,0)||0),0),rules:[...new Set(results.flatMap(x=>x.accessibility?.violations.map(v=>v.id)||[]))]}:null,findings:results.filter(x=>x.errors.length||!x.layout||x.http>=500||x.layout.scroll>x.width+1||x.layout.bodyChars===0).map(x=>({route:x.route,theme:x.theme,http:x.http,errors:x.errors,layout:x.layout}))}))
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
