/** Local simulated accounts and fictional manuscript; no real work or contributions. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',work='cccccccc-cccc-4ccc-accc-cccccccccccc',proposal='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const data=actor=>({work:{id:work,title:'Obra de QA',creator_id:a,allow_contributions:true},permissions:{is_owner:actor===a,can_submit:true,can_review:actor===a,can_merge:actor===a},chapters:[],collaborators:[],contributions:[{id:proposal,contributor_id:actor,username:'qa',display_name:'QA',type:'NEW_CHAPTER',title:actor===a?'Proposta privada Alfa QA':'Proposta Beta QA',chapter_id:null,proposed_chapter_title:'Capítulo teste',proposed_content:actor===a?'<p>Manuscrito privado Alfa QA</p>':'<p>Manuscrito Beta QA</p>',note:'Nota fictícia',status:'OPEN',created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),merged_at:null,reviews:[]}]})
let oldDelay=false,writeDelay=false,reads=[],writes=[],checks=0
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/get_collaboration_hub')){reads.push(actor);if(oldDelay&&actor===a)await new Promise(r=>setTimeout(r,1200));return actor?send(200,data(actor)):send(403,{message:'AUTH_REQUIRED'})}
 if(p.endsWith('/invite_work_collaborator')||p.endsWith('/merge_work_contribution')||p.endsWith('/submit_work_contribution')){writes.push({actor,body,p});if(writeDelay)await new Promise(r=>setTimeout(r,1200));return send(actor?200:403,actor?proposal:{message:'denied'})}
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
  async function open(width=390,id=a,theme=null){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme||'light'});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());if(theme)await ctx.addInitScript(theme=>localStorage.setItem('archiveNovaTheme',theme),theme);const p=await ctx.newPage();await p.goto(origin+'/works/'+work+'/contribute');return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const button=(t,id)=>t.p.getByRole('button').filter({hasText:id===a?'Proposta privada Alfa QA':'Proposta Beta QA'})
  const fill=(t)=>t.p.getByPlaceholder('Ex.: Corrige continuidade do capítulo 3').fill('Rascunho não enviado Alfa QA')
  if(process.env.NOVA_QA_AUTH_VISUAL==='1'){await require('./authenticated-visual.cjs').runAuthenticatedVisual('collaboration-session-privacy',[{name:'collaboration',open:(w,t)=>open(w,a,t),ready:async t=>{await button(t,a).click();await t.p.getByText('Manuscrito privado Alfa QA').waitFor()},extra:[['proposal-draft',fill]]}],{check:()=>{eq(writes.length,0)}});return}
  if(process.env.NOVA_QA_LEGACY==='1'){const t=await open();await button(t,a).click();await t.p.getByText('Manuscrito privado Alfa QA').waitFor();await fill(t);await change(t,b);await t.p.waitForTimeout(1000);eq(await t.p.getByText('Manuscrito privado Alfa QA').count(),1);eq(await t.p.getByPlaceholder('Ex.: Corrige continuidade do capítulo 3').inputValue(),'Rascunho não enviado Alfa QA');await t.ctx.close();return}
  for(const w of [320,390,1366]){const t=await open(w);await button(t,a).click();await t.p.getByText('Manuscrito privado Alfa QA').waitFor();if(process.env.NOVA_QA_SCREENSHOTS){require('node:fs').mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await t.p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/collab-'+w+'.png'})}await fill(t);await change(t,b);await button(t,b).waitFor();eq(await t.p.getByText('Manuscrito privado Alfa QA').count(),0);eq(await t.p.getByPlaceholder('Ex.: Corrige continuidade do capítulo 3').inputValue(),'');eq(await t.p.getByRole('heading',{name:'Convidar colaborador'}).count(),0);await change(t,null);await t.p.getByRole('button',{name:'Entrar',exact:true}).first().waitFor();eq(await button(t,b).count(),0);eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await t.ctx.close()}
  oldDelay=true;const s=reads.length,d=await open();for(let i=0;i<50&&!reads.slice(s).includes(a);i++)await new Promise(r=>setTimeout(r,25));eq(reads.slice(s).includes(a),true);await change(d,b);await button(d,b).waitFor();await d.p.waitForTimeout(1400);eq(await button(d,a).count(),0);await d.ctx.close();oldDelay=false
  const t=await open();await button(t,a).click();await t.p.getByRole('button',{name:'Aceitar e mesclar',exact:true}).click();const before=writes.length;await t.p.getByRole('dialog').waitFor();await change(t,b);await button(t,b).waitFor();eq(await t.p.getByRole('dialog').count(),0);eq(writes.length,before);await t.ctx.close()
  const q=await open();await button(q,a).waitFor();await q.p.getByPlaceholder('@username').fill('qa_beta');writeDelay=true;await q.p.getByRole('button',{name:'Enviar convite'}).click();for(let i=0;i<50&&writes.length===before;i++)await new Promise(r=>setTimeout(r,25));eq(writes.length,before+1);await change(q,b);await button(q,b).waitFor();await q.p.waitForTimeout(1400);eq(await q.p.getByText('Convite enviado.',{exact:true}).count(),0);await q.ctx.close()
 }finally{await browser?.close();app?.kill();stub.close();console.log('Collaboration viewer lifecycle assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
