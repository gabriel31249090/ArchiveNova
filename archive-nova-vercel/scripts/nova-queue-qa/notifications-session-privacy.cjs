/** Fictional local notification accounts; no real notification data. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const item=(actor)=>({id:actor===a?'cccccccc-cccc-4ccc-accc-cccccccccccc':'dddddddd-dddd-4ddd-addd-dddddddddddd',type:'NEW_CHAPTER',work_title:actor===a?'Notificação privada Alfa QA':'Notificação privada Beta QA',work_id:'eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',created_at:new Date().toISOString(),read_at:null})
let oldDelay=false,writeDelay=false,reads=[],writes=0,checks=0,readBy={},unreadCount={}
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/notifications_feed')){reads.push(actor);const result=actor?{items:readBy[actor]&&body.unread_only?[]:[{...item(actor),read_at:readBy[actor]?new Date().toISOString():null}],unread_count:readBy[actor]?0:1}:{items:[],unread_count:0};if(oldDelay&&actor===a)await new Promise(r=>setTimeout(r,1200));return send(200,result)}
 if(p.endsWith('/mark_notification_read')||p.endsWith('/mark_all_notifications_read')){writes++;if(writeDelay)await new Promise(r=>setTimeout(r,1200));if(actor)readBy[actor]=true;return send(200,null)}
 if(p.endsWith('/profiles'))return actor?send(200,{id:actor,username:'qa_viewer',display_name:'QA Viewer',role:'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(width=390,id=a,theme=null){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme||'light'});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());if(theme)await ctx.addInitScript(theme=>localStorage.setItem('archiveNovaTheme',theme),theme);await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'));const p=await ctx.newPage();await p.goto(origin+'/notifications');return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const row=(t,id)=>t.p.locator('.notification-row').filter({hasText:item(id).work_title})
  if(process.env.NOVA_QA_AUTH_VISUAL==='1'){await require('./authenticated-visual.cjs').runAuthenticatedVisual('notifications-session-privacy',[{name:'notifications',open:(w,t)=>open(w,a,t),ready:t=>row(t,a).waitFor(),extra:[['unread-filter',async t=>{await t.p.getByRole('button',{name:'Somente não lidas'}).click();await row(t,a).waitFor()}]]}],{check:()=>{eq(writes,0)}});return}
  if(process.env.NOVA_QA_NOTIFICATION_POLISH==='1'){
    const fs=require('node:fs'),dest=process.env.NOVA_QA_SCREENSHOTS; if(dest)fs.mkdirSync(dest,{recursive:true})
    for(const w of [320,390,1366])for(const theme of ['light','dark']){
      readBy={};const t=await open(w,a,theme),p=t.p;await row(t,a).waitFor()
      eq(await p.getByRole('button',{name:'Somente não lidas'}).getAttribute('aria-pressed'),'false')
      eq(await p.getByRole('link',{name:'Preferências'}).getAttribute('href'),'/settings/notifications')
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      eq(await p.locator('.notifications-head-actions button,.notifications-head-actions a,.notifications-category-tabs button').evaluateAll(xs=>xs.every(x=>x.getBoundingClientRect().height>=44)),true)
      if(dest)await p.screenshot({path:dest+'/notifications-'+w+'-'+theme+'-pt.png'})
      await p.getByRole('button',{name:'English',exact:true}).click()
      await p.getByRole('button',{name:'Unread only'}).waitFor()
      eq(await row(t,a).innerText().then(x=>x.includes(item(a).work_title)),true)
      eq(await row(t,a).getByText('New chapter published',{exact:true}).count(),1)
      eq(await p.getByRole('button',{name:'Mark all as read'}).count(),1)
      await p.getByRole('button',{name:/Updates/}).click();await row(t,a).waitFor()
      eq(await p.getByRole('button',{name:/Updates/}).getAttribute('aria-pressed'),'true')
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      if(dest)await p.screenshot({path:dest+'/notifications-'+w+'-'+theme+'-en.png'})
      await t.ctx.close()
    }eq(writes,0); console.log('Notification polish visual assertions:',checks);return
  }
  if(process.env.NOVA_QA_LEGACY==='1'){const t=await open();await row(t,a).waitFor();await change(t,b);await t.p.waitForTimeout(1000);eq(await row(t,a).count(),1);await t.ctx.close();return}
  for(const w of [320,390,1366]){readBy={};const t=await open(w);await row(t,a).waitFor();eq(await row(t,a).count(),1);await change(t,b);await row(t,b).waitFor();eq(await row(t,a).count(),0);await t.p.getByRole('button',{name:'Somente não lidas'}).click();await row(t,b).waitFor();await t.p.getByRole('button',{name:'Marcar todas como lidas'}).click();await t.p.getByRole('heading',{name:'Tudo lido'}).waitFor();eq(await row(t,b).count(),0);await change(t,null);await t.p.getByRole('heading',{name:'Entre para ver sua atividade.'}).waitFor();eq(await t.p.locator('.notification-row').count(),0);eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await t.ctx.close()}
  readBy={};oldDelay=true;const start=reads.length,d=await open();for(let i=0;i<50&&!reads.slice(start).includes(a);i++)await new Promise(r=>setTimeout(r,25));eq(reads.slice(start).includes(a),true);await change(d,b);await row(d,b).waitFor();await d.p.waitForTimeout(1400);eq(await row(d,a).count(),0);await d.ctx.close();oldDelay=false
  readBy={};const t=await open();await row(t,a).waitFor();writeDelay=true;const before=writes;await row(t,a).click();for(let i=0;i<50&&writes===before;i++)await new Promise(r=>setTimeout(r,25));eq(writes,before+1);await change(t,b);await row(t,b).waitFor();await t.p.waitForTimeout(1400);eq(new URL(t.p.url()).pathname,'/notifications');eq(await row(t,b).count(),1);await t.ctx.close()
 }finally{await browser?.close();app?.kill();stub.close();console.log('Notification viewer lifecycle assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
