// Synthetic populated workspace navigation in short desktop/tablet and mobile.
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync,writeFileSync}=require('node:fs'),{join,resolve}=require('node:path')
const {name,launch,fixture,isolateMockNetwork,routeLocalFixture}=require('./browser-engine.cjs')
const root=resolve(__dirname,'../..'),db='http://127.0.0.1:3119',id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const display='Autora fictícia da Biblioteca das Constelações',username='autora_ficticia_constelacoes'
const user={id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user})).toString('base64url')
const fandoms=['Crônicas da Biblioteca Astral','O Clube de Escritores Noturnos','Ficção Científica Intergaláctica','Histórias da Cidade de Cristal','Mistérios de um Reino Esquecido','ConstelaçõesFantásticasEntreUniversos'].map((name,i)=>({id:'00000000-0000-4000-8000-00000000000'+i,name,slug:'fandom-qa-'+i,work_count:6-i,total_words:800}))
const stub=createServer((req,res)=>{
  const p=new URL(req.url,db).pathname
  res.setHeader('access-control-allow-origin','*');res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
  function send(value,status=200){res.statusCode=status;res.end(JSON.stringify(value))}
  if(req.method==='OPTIONS')return send({})
  if(p.endsWith('/auth/v1/user'))return send(user)
  if(p.endsWith('/profiles'))return send({id,username,display_name:display,role:'USER',status:'ACTIVE'})
  if(p.endsWith('/active_fandoms'))return send(fandoms)
  if(p.endsWith('/personalized_home'))return send({viewer:{authenticated:true,library_count:5,unread_notifications:2},stats:{works:18,users:4,fandoms:6,words:16000},fandoms})
  if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send({})
  return send([])
})
const axe=require('axe-core')
const out=process.env.NOVA_QA_RESULTS||'/tmp/nova-populated-'+name,baseline=process.env.NOVA_QA_BASELINE==='1',rows=[]
let checks=0,failures=0,axeViews=0,axeIncomplete=0
function check(v,label){checks++;if(!v){failures++;if(!baseline)throw Error(label);console.log('Baseline issue:',label)}}
async function main(){
 let app,browser,tls
 try{
  mkdirSync(out,{recursive:true})
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:3109')).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  tls=await fixture(3109);browser=await launch()
  for(const [width,height] of [[1024,768],[1366,768],[768,1024],[390,844],[1024,600]])for(const route of ['/home','/explore'])for(const theme of ['light','dark']){
   const ctx=await browser.newContext({...tls.context,viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme})
   await isolateMockNetwork(ctx)
   await ctx.addInitScript(t=>localStorage.setItem('archiveNovaTheme',t),theme)
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:tls.origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>routeLocalFixture(r,tls,db))
   const page=await ctx.newPage();await page.goto(tls.origin+route)
   const side=page.locator('#nova-sidebar-navigation'),profile=side.locator('.profile-mini')
   await profile.getByText(display,{exact:true}).waitFor({state:'attached'})
   await side.getByText(fandoms[5].name,{exact:true}).waitFor({state:'attached'})
   if(width<=800)await page.getByRole('button',{name:'Abrir menu'}).click()
   const metrics=()=>side.evaluate(side=>{
    const r=side.getBoundingClientRect(),p=side.querySelector('.profile-mini'),pr=p.getBoundingClientRect(),link=side.querySelector('.dynamic-links a:last-child'),lr=link.getBoundingClientRect(),visible=el=>{const b=el.getBoundingClientRect();return b.top>=-1&&b.bottom<=innerHeight+1&&b.left>=-1&&b.right<=innerWidth+1}
    return {height:innerHeight,sideBottom:r.bottom,sideRight:r.right,profileBottom:pr.bottom,profileRight:pr.right,lastFandomRight:lr.right,clientHeight:side.clientHeight,scrollHeight:side.scrollHeight,scrollTop:side.scrollTop,overflowY:getComputedStyle(side).overflowY,profileVisible:visible(p),horizontal:side.scrollWidth<=side.clientWidth+1,docHorizontal:document.documentElement.scrollWidth<=innerWidth+1}
   })
   const before=await metrics()
   await page.screenshot({path:join(out,route.slice(1)+'-'+width+'x'+height+'-'+theme+'-top.png')})
   // Real wheel scroll, no scrollIntoView workaround.
   await page.mouse.move(100,Math.min(height-60,500))
   // WPE wheel animations may finish after the input promise resolves.
   for(let attempt=0;attempt<3;attempt++){
    await page.mouse.wheel(0,1600);await page.waitForTimeout(350)
    if((await metrics()).profileVisible)break
   }
   const after=await metrics()
   // Verify keyboard focus brings the real control into view.
   await profile.focus()
   await page.waitForTimeout(400)
   const focused=await metrics()
   const ok=await profile.evaluate(e=>{const r=e.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return document.activeElement===e&&!!hit&&e.contains(hit)})
   rows.push({route,width,height,theme,before,after,focused,focusHit:ok})
   await page.screenshot({path:join(out,route.slice(1)+'-'+width+'x'+height+'-'+theme+'-profile.png')})
   check(before.horizontal,'sidebar horizontal overflow '+route+' '+width+' '+theme)
   check(before.docHorizontal,'document horizontal overflow '+route+' '+width+' '+theme)
   check(after.profileVisible,'profile unreachable by wheel '+route+' '+width+' '+theme)
   check(focused.profileVisible&&ok,'profile inaccessible on keyboard '+route+' '+width+' '+theme)
   if(!baseline){
    // Follow the actual tab order from the final fandom to all account controls.
    await side.locator('.dynamic-links a').last().focus()
    for(const selector of ['.theme-toggle:not(.nova-appearance-link)','.nova-appearance-link','.profile-mini']){
      await page.keyboard.press('Tab')
      check(await side.locator(selector).evaluate(e=>{const r=e.getBoundingClientRect();return e===document.activeElement&&r.top>=-1&&r.bottom<=innerHeight+1}),'keyboard traversal '+selector+' '+route+' '+width)
    }
    await page.evaluate(axe.source)
    const result=await side.evaluate(async e=>{const a=await window.axe.run(e,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:a.incomplete.reduce((n,v)=>n+v.nodes.length,0)}})
    axeViews++;axeIncomplete+=result.incomplete
    rows[rows.length-1].axe=result
    check(result.violations.length===0,'populated sidebar axe '+JSON.stringify(result.violations))
    // The theme toggle remains usable without the main page jumping.
    const themeButton=side.locator('.theme-toggle:not(.nova-appearance-link)')
    await themeButton.click()
    await page.waitForFunction(t=>document.documentElement.dataset.theme===t,theme==='dark'?'light':'dark')
    check(await side.locator('.profile-mini').getByText(display,{exact:true}).count()===1,'theme preserves profile')
    await themeButton.click()
    await page.waitForFunction(t=>document.documentElement.dataset.theme===t,theme)
    await page.mouse.move(100,Math.min(height-60,500))
    for(let attempt=0;attempt<3;attempt++){
     await page.mouse.wheel(0,-1800);await page.waitForTimeout(350)
     if((await metrics()).scrollTop<=1)break
    }
    check((await metrics()).scrollTop<=1,'wheel scroll back to navigation top')
   }
   if(width<=800){await page.keyboard.press('Escape');check(await side.evaluate(e=>getComputedStyle(e).visibility)==='hidden','mobile Escape closes');check(await page.getByRole('button',{name:'Abrir menu'}).evaluate(e=>e===document.activeElement),'trigger focus restored')}
   await ctx.close()
  }
 }finally{writeFileSync(join(out,'results.json'),JSON.stringify({name,checks,failures,axeViews,axeIncomplete,rows},null,2));await browser?.close();await tls?.close();app?.kill();stub.close();console.log(name,'checks',checks,'failures',failures,'axe views',axeViews,'incomplete',axeIncomplete)}
}
main().catch(e=>{console.error(e);process.exitCode=1})
