/** Verify ordinary menu journeys using exclusively fictional profiles and loopback fixtures. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),fs=require('node:fs'),assert=require('node:assert/strict'),axe=require('axe-core'),root=require('node:path').resolve(__dirname,'../..')
const {staffNavigationRole}=require('../../lib/nova-staff-navigation.ts')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
const ids={admin:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',mod:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',user:'cccccccc-cccc-4ccc-accc-cccccccccccc',inactive:'dddddddd-dddd-4ddd-addd-dddddddddddd',error:'eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee'}
const profiles={
 [ids.admin]:{username:'administrator_qa',display_name:'Administrator QA',role:'ADMIN',status:'ACTIVE'},
 [ids.mod]:{username:'moderator_qa',display_name:'Moderator QA',role:'MODERATOR',status:'ACTIVE'},
 [ids.user]:{username:'reader_qa',display_name:'Reader QA',role:'USER',status:'ACTIVE'},
 [ids.inactive]:{username:'inactive_qa',display_name:'Inactive QA',role:'ADMIN',status:'SUSPENDED'},
 [ids.error]:{username:'failed_qa',display_name:'Failed QA',role:'ADMIN',status:'ACTIVE'},
}
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens=Object.fromEntries(Object.values(ids).map(id=>[id,tok(id)]))
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
let reads=[],delayed=false,authUnavailable=false,checks=0
const eq=(a,b,msg)=>{assert.deepEqual(a,b,msg);checks++},yes=(v,msg)=>eq(Boolean(v),true,msg)
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const stub=createServer(async(req,res)=>{
 const u=new URL(req.url,db),p=u.pathname,actor=Object.keys(tokens).find(id=>(req.headers.authorization||'').includes(tokens[id]))||null
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor&&(!authUnavailable||actor!==ids.admin)?send(200,user(actor)):send(401,{message:'Synthetic session unavailable'})
 if(p.endsWith('/profiles')){
  const id=u.searchParams.get('id')?.replace('eq.','')
  if(u.searchParams.get('select')?.includes('role,status'))reads.push({actor,id})
  if(actor===ids.admin&&delayed)await wait(900)
  if(actor===ids.error)return send(503,{message:'Synthetic profile unavailable'})
  return actor&&id===actor?send(200,{id:actor,...profiles[actor]}):send(200,null)
 }
 if(p.endsWith('/personalized_home'))return send(200,{viewer:{authenticated:!!actor},stats:{works:12,users:8,fandoms:2,words:1500},recent:[],recommended:[],following:[],continue_reading:[],fandoms:[]})
 if(p.endsWith('/platform_stats'))return send(200,{works:12,users:8,fandoms:2,words:1500})
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 if(p.endsWith('/notifications')){if(req.method==='HEAD'){res.setHeader('content-range','*/0');res.statusCode=200;return res.end()}return send(200,[])}
 if(p.endsWith('/faq_items'))return send(200,[{id:'1',category:'Account',question:'Synthetic FAQ',answer:'Synthetic answer',published:true,position:10}])
 return send(200,[])
})
async function main(){
 for(const [x,y] of [[null,null],[undefined,null],[{},null],[{role:'ADMIN'},null],[{role:'MODERATOR',status:'SUSPENDED'},null],[{role:'ADMIN',status:'ACTIVE'},'ADMIN'],[{role:'MODERATOR',status:'ACTIVE'},'MODERATOR'],[{role:'USER',status:'ACTIVE'},null],[{role:'ADMIN',status:'DELETED'},null],[{role:'admin',status:'ACTIVE'},null],[{role:'ADMIN',status:'active'},null],[{role:['ADMIN'],status:'ACTIVE'},null],[{role:'ADMIN',status:'PENDING'},null]])eq(staffNavigationRole(x),y)
 let app,browser
 const out=process.env.NOVA_QA_SCREENSHOTS;if(out)fs.mkdirSync(out,{recursive:true})
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await wait(250)}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(width,theme,id,frame='archive'){
   const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<500?2:1,reducedMotion:'reduce',serviceWorkers:'block',colorScheme:theme})
   if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}])
   await ctx.addInitScript(({theme,frame})=>{localStorage.setItem('archiveNovaTheme',theme);if(!localStorage.getItem('archive-nova:ui-locale:v1'))localStorage.setItem('archive-nova:ui-locale:v1','en');localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette:'classic',frame,background:'default',effects:'full'}))},{theme,frame})
   const outside=[],adminTraffic=[]
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin&&u.pathname.startsWith('/admin')){adminTraffic.push(u.pathname);return r.abort()}if([origin,db].includes(u.origin)||['data:','blob:'].includes(u.protocol))return r.continue();outside.push(u.origin);return r.abort()})
   const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));return {ctx,p,outside,adminTraffic,errors}
  }
  async function goto(t,path){
   await t.p.goto(origin+path)
   const isWorkspace=path==='/explore'||path==='/home'
   const panel=t.p.locator(isWorkspace?'#nova-sidebar-navigation':'#nova-header-navigation')
   await panel.waitFor({state:'attached'})
   const trigger=t.p.locator(isWorkspace?'.nova-discovery-topbar .menu-button':'.nova-header .nova-menu-button')
   if(await trigger.isVisible()&&!await panel.isVisible()){await trigger.focus();await trigger.press('Enter');await panel.waitFor({state:'visible'});await wait(200)}
   return {panel,trigger,isWorkspace}
  }
  async function ensureOpen(t,panel,path){
   if(await panel.isVisible())return
   const trigger=t.p.locator(path==='/explore'?'.nova-discovery-topbar .menu-button':'.nova-header .nova-menu-button');await trigger.click();await panel.waitFor({state:'visible'});await wait(150)
  }
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const routes=['/explore','/home','/faq']
  const hrefs=['/moderation','/sac/staff','/admin','/admin/ads']
  const checkLinks=async(panel,role)=>{
    const counts=await Promise.all(hrefs.map(h=>panel.locator('a[href="'+h+'"]').count()))
    eq(counts,role==='ADMIN'?[1,1,1,1]:role==='MODERATOR'?[1,1,0,0]:[0,0,0,0])
    eq(await panel.locator('.nova-staff-nav-group').count(),role==='ADMIN'?2:role==='MODERATOR'?1:0)
    if(role){await panel.locator('a[href="/sac/staff"]').waitFor({state:'visible'});yes(await panel.locator('a[href="/moderation"]').evaluate(e=>e.getBoundingClientRect().height>=44))
      const link=panel.locator('a[href="'+(role==='ADMIN'?'/admin/ads':'/sac/staff')+'"]');await link.scrollIntoViewIfNeeded();yes(await link.isVisible());yes(await link.evaluate(e=>{const r=e.getBoundingClientRect(),top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.width>0&&r.height>=44&&(e===top||e.contains(top))}),'staff link reaches visible scroll area')
    }
  }
  async function audit(t,panel,label){
   await t.p.evaluate(()=>document.activeElement?.blur());await t.p.waitForTimeout(100);await t.p.evaluate(axe.source)
   const result=await t.p.evaluate(async selector=>{const r=await window.axe.run(document.querySelector(selector),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {v:r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.length}},'#'+await panel.getAttribute('id'))
   console.log('MENU AXE',label,JSON.stringify(result));eq(result.v.length,0);eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(out)await t.p.screenshot({path:out+'/staff-menu-'+label+'.png',animations:'disabled'})
  }
  for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark'],[1920,'dark']]){
   const t=await open(width,theme,ids.admin)
   for(const path of routes){
    const {panel,trigger,isWorkspace}=await goto(t,path)
    await panel.locator('a[href="/admin/ads"]').waitFor({state:'attached'})
    await checkLinks(panel,'ADMIN')
    yes(await panel.getByText('Staff',{exact:true}).isVisible());yes(await panel.getByText('Administration',{exact:true}).isVisible())
    eq(await panel.locator('a[href="/admin/ads"]').innerText().then(s=>s.trim()),'Nova Partners · Advertising')
    eq(await panel.locator('a[href="/admin/ads"]').getAttribute('href'),'/admin/ads')
    yes(await panel.locator('a[href="/admin/ads"]').evaluate(e=>getComputedStyle(e).boxShadow!=='none'),'Archive depth')
    // Current route remains visible in ordinary navigation; member-only links remain.
    yes(await panel.locator('a[href="/write"]').count());yes(await panel.locator('a[href="/classics"]').count());yes(await panel.locator('a[href="/settings/profile"]').count())
    if(isWorkspace)eq(await panel.locator('a[aria-current=page]').getAttribute('href'),path)
    await audit(t,panel,width+'-'+theme+'-'+path.slice(1)+'-admin')
    if(await trigger.isVisible()){
      // Close by Escape from the menu, focus returns to existing trigger.
      await panel.locator('a[href="/admin/ads"]').focus();await t.p.keyboard.press('Escape');eq(await trigger.getAttribute('aria-expanded'),'false');eq(await trigger.evaluate(e=>document.activeElement===e),true)
    }
   }
   // Change language without changing account or the appearance theme.
   await t.p.getByRole('button',{name:'Português (Brasil)',exact:true}).click()
   const trigger=t.p.locator('.nova-header .nova-menu-button');await trigger.click();const panel=t.p.locator('#nova-header-navigation')
   await panel.getByText('Equipe',{exact:true}).waitFor();eq(await panel.locator('a[href="/admin/ads"]').innerText().then(x=>x.trim()),'Nova Partners · Publicidade')
   eq(await t.p.locator('html').getAttribute('data-nova-palette'),'classic');eq(t.adminTraffic.length,0);eq(t.outside.length,0);eq(t.errors.length,0);await t.ctx.close()
  }
  // Role matrix, actual three entry points, no privileged routes fetched.
  for(const [role,id] of [['MODERATOR',ids.mod],[null,ids.user],[null,ids.inactive],[null,ids.error],[null,null]]){
   const t=await open(390,'dark',id)
   for(const path of routes){
    const before=reads.length,{panel}=await goto(t,path)
    if(id){await t.p.waitForFunction(()=>Boolean(document.querySelector('.sidebar .profile-mini')||document.querySelector('.nova-header-actions')));for(let i=0;i<50&&!reads.slice(before).some(r=>r.actor===id);i++)await wait(30);yes(reads.slice(before).some(r=>r.actor===id));if(id===ids.error)await wait(300);else await wait(150)}
    else await wait(250)
    await checkLinks(panel,role)
    if(role==='MODERATOR')yes(await panel.getByText('Staff',{exact:true}).isVisible())
   }
   eq(t.adminTraffic.length,0);eq(t.outside.length,0);eq(t.errors.length,0);await t.ctx.close();console.log('ROLE',role||'NONE',id||'GUEST','OK')
  }
  // Ordinary viewer changes, stale request cancellation, and role verification after refocus.
  for(const path of ['/explore','/faq']){
   const t=await open(390,'dark',ids.admin),{panel}=await goto(t,path)
   await panel.locator('a[href="/admin/ads"]').waitFor({state:'attached'});await ensureOpen(t,panel,path);await checkLinks(panel,'ADMIN')
   delayed=true;await t.p.evaluate(()=>window.dispatchEvent(new Event('focus')));await panel.locator('a[href="/admin/ads"]').waitFor({state:'detached'})
   await change(t,ids.mod);await panel.locator('a[href="/sac/staff"]').waitFor({state:'attached'});await wait(1200);await ensureOpen(t,panel,path);await checkLinks(panel,'MODERATOR')
   delayed=false;await change(t,ids.user);await panel.locator('a[href="/moderation"]').waitFor({state:'detached'});await checkLinks(panel,null)
   await change(t,ids.admin);await panel.locator('a[href="/admin/ads"]').waitFor({state:'attached'});await ensureOpen(t,panel,path);await checkLinks(panel,'ADMIN')
   profiles[ids.admin].role='USER';await t.p.evaluate(()=>window.dispatchEvent(new Event('focus')));await panel.locator('a[href="/admin/ads"]').waitFor({state:'detached'});await wait(250);await checkLinks(panel,null)
   profiles[ids.admin].role='ADMIN';await t.p.evaluate(()=>window.dispatchEvent(new Event('focus')));await panel.locator('a[href="/admin/ads"]').waitFor({state:'attached'});await ensureOpen(t,panel,path);await checkLinks(panel,'ADMIN')
   authUnavailable=true;await t.p.evaluate(()=>window.dispatchEvent(new Event('focus')));await panel.locator('a[href="/admin/ads"]').waitFor({state:'detached'});await wait(300);await checkLinks(panel,null)
   authUnavailable=false;await change(t,null);await checkLinks(panel,null);eq(t.adminTraffic.length,0);eq(t.outside.length,0);eq(t.errors.length,0);await t.ctx.close()
  }
  for(const frame of ['medieval','victorian','cozy','lofi','beach']){
   const t=await open(390,'dark',ids.admin,frame)
   for(const path of ['/home','/faq']){
    const {panel}=await goto(t,path)
    await panel.locator('a[href="/admin/ads"]').waitFor({state:'attached'});await checkLinks(panel,'ADMIN')
    eq(await t.p.locator('html').getAttribute('data-nova-frame'),frame)
    const regular=panel.locator('a[href="/classics"]'),staff=panel.locator('a[href="/admin/ads"]')
    const style=link=>link.evaluate(e=>{const s=getComputedStyle(e);return [s.borderTopLeftRadius,s.backgroundImage,s.boxShadow]})
    eq(await style(regular),await style(staff),'ordinary and staff menu use the same selected frame')
    yes((await style(staff))[1]!=='none','frame detail')
    await audit(t,panel,'390-dark-'+path.slice(1)+'-'+frame)
   }
   eq(t.adminTraffic.length,0);eq(t.outside.length,0);eq(t.errors.length,0);await t.ctx.close()
  }
  console.log('PASS',checks,'staff navigation checks')
 }finally{await browser?.close();app?.kill();stub.closeAllConnections();stub.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
