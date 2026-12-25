/** Two local fictional identities; no email or real notification settings. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const defaults={kudos:true,comments:true,replies:true,follows:true,chapters:true,collaborations:true,moderation:true,email_digest:'OFF'}
const original={[a]:{...defaults,kudos:false,email_digest:'DAILY'},[b]:{...defaults,kudos:true,email_digest:'WEEKLY'}}
let vals=structuredClone(original),oldDelay=false,writeDelay=false,reads=[],writes=[],checks=0
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const u=new URL(req.url,db),p=u.pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/notification_preferences')){
  if(req.method==='GET'){reads.push(actor);if(!actor||u.searchParams.get('user_id')!=='eq.'+actor)return send(403,{message:'denied'});const snapshot=structuredClone(vals[actor]);if(oldDelay&&actor===a)await new Promise(r=>setTimeout(r,1200));return send(200,{user_id:actor,...snapshot})}
  writes.push({actor,body});if(!actor||body.user_id!==actor)return send(403,{message:'denied'});if(writeDelay)await new Promise(r=>setTimeout(r,1200));vals[actor]={...body};return send(200,[])
 }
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
  async function open(width=390,id=a){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());const p=await ctx.newPage();await p.goto(origin+'/settings/notifications');return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const select=t=>t.p.getByLabel('Resumo por e-mail',{exact:false})
  const prefs=(t,v)=>t.p.waitForFunction(v=>document.querySelector('.notification-settings-page select')?.value===v,v)
  if(process.env.NOVA_QA_LEGACY==='1'){const t=await open();await prefs(t,'DAILY');await change(t,b);await t.p.waitForTimeout(1000);eq(await select(t).inputValue(),'DAILY');await t.p.getByRole('button',{name:'Salvar preferências'}).click();for(let i=0;i<50&&!writes.length;i++)await new Promise(r=>setTimeout(r,25));eq(writes.at(-1).actor,b);eq(writes.at(-1).body.user_id,a);eq(writes.at(-1).body.email_digest,'DAILY');eq(vals[b].email_digest,'WEEKLY');await t.ctx.close();return}
  for(const w of [320,390,1366]){vals=structuredClone(original);const t=await open(w);await prefs(t,'DAILY');eq(await select(t).inputValue(),'DAILY');await change(t,b);await prefs(t,'WEEKLY');eq(await select(t).inputValue(),'WEEKLY');if(w===390){await t.p.addScriptTag({content:require('axe-core').source});const scan=await t.p.evaluate(()=>axe.run('.notification-settings-page',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));eq(scan.violations.map(v=>v.id),[])}if(process.env.NOVA_QA_SCREENSHOTS){require('node:fs').mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await t.p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/prefs-'+w+'.png'})}await t.p.getByRole('checkbox',{name:/Kudos/}).uncheck();await t.p.getByRole('button',{name:'Salvar preferências'}).click();await t.p.getByText('Preferências salvas.').waitFor();eq(writes.at(-1).actor,b);eq(writes.at(-1).body.email_digest,'WEEKLY');eq(writes.at(-1).body.kudos,false);await change(t,null);await t.p.getByRole('heading',{name:'Entre para editar suas notificações.'}).waitFor();eq(await t.p.locator('.notification-settings-page input').count(),0);eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await t.ctx.close()}
  vals=structuredClone(original);oldDelay=true;const s=reads.length,d=await open();for(let i=0;i<50&&!reads.slice(s).includes(a);i++)await new Promise(r=>setTimeout(r,25));eq(reads.slice(s).includes(a),true);await change(d,b);await prefs(d,'WEEKLY');await d.p.waitForTimeout(1400);eq(await select(d).inputValue(),'WEEKLY');await d.ctx.close();oldDelay=false
  vals=structuredClone(original);const t=await open();await prefs(t,'DAILY');writeDelay=true;const before=writes.length;await t.p.getByRole('button',{name:'Salvar preferências'}).click();for(let i=0;i<50&&writes.length===before;i++)await new Promise(r=>setTimeout(r,25));eq(writes.length,before+1);await change(t,b);await prefs(t,'WEEKLY');await t.p.waitForTimeout(1400);eq(await t.p.getByText('Preferências salvas.').count(),0);eq(vals[b].email_digest,'WEEKLY');await t.ctx.close()
 }finally{await browser?.close();app?.kill();stub.close();console.log('Notification preference lifecycle assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
