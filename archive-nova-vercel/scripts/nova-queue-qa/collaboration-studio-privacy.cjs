/** Isolated fake author accounts and draft lists. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',draft='cccccccc-cccc-4ccc-accc-cccccccccccc'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)},session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)}),cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
let oldDelay=false,writeDelay=false,reads=[],writes=[],checks=0,status='PENDING'
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(code,value)=>{res.statusCode=code;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/my_draft_collaborations')){reads.push(actor);if(oldDelay&&actor===a)await new Promise(r=>setTimeout(r,1200));if(!actor)return send(403,{message:'denied'});return send(200,{owned:[{id:draft,title:actor===a?'Rascunho privado Alfa QA':'Rascunho Beta QA',updated_at:new Date(0).toISOString(),collaborators:0}],shared:actor===a?[{id:'dddddddd-dddd-4ddd-addd-dddddddddddd',title:status==='DECLINED'?'Convite recusado':'Convite QA',updated_at:new Date(0).toISOString(),role:'BETA_READER',status,owner_username:status==='DECLINED'?'':'qa_owner',owner_display_name:'QA'}]:[]})}
 if(p.endsWith('/respond_draft_invite')){writes.push({actor,body});if(writeDelay)await new Promise(r=>setTimeout(r,1200));if(actor!==a)return send(403,{message:'denied'});status=body.accept_invite?'ACCEPTED':'DECLINED';return send(200,null)}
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
  async function open(w=390,id=a,locale='pt-BR',theme='light'){const ctx=await browser.newContext({viewport:{width:w,height:900},serviceWorkers:'block',reducedMotion:'reduce'});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());await ctx.addInitScript(({locale,theme})=>{localStorage.setItem('archive-nova:ui-locale:v1',locale);localStorage.setItem('archiveNovaTheme',theme)},{locale,theme});const p=await ctx.newPage();await p.goto(origin+'/collaboration');return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const seen=(t,text)=>t.p.getByText(text,{exact:true}).first().waitFor(),count=(t,text)=>t.p.getByText(text,{exact:true}).count()
  if(process.env.NOVA_QA_COLLAB_UI==='1'){
    for(const [w,locale,theme] of [[320,'en','dark'],[390,'pt-BR','light'],[768,'en','light'],[1366,'pt-BR','dark']]){
      status='PENDING';const t=await open(w,a,locale,theme),p=t.p,en=locale==='en',tr=(pt,enText)=>en?enText:pt
      await seen(t,'Convite QA');const shell=p.locator('.draft-collab-page'),before=writes.length
      eq(await shell.getByRole('heading',{name:tr('Convites pendentes','Pending invitations')}).count(),1)
      eq(await shell.locator('.collab-studio-summary strong').allTextContents(),['1','1','0'])
      eq(await shell.getByText(tr('Pode ler e enviar feedback privado.','Can read and leave private feedback.'),{exact:true}).isVisible(),true)
      eq(await shell.getByRole('link',{name:tr('Equipe e feedback','Team and feedback')}).getAttribute('href'),'/write/'+draft+'/collaborate')
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/collab-studio-'+w+'-'+theme+'.png',fullPage:true})
      await shell.getByRole('button',{name:tr('Aceitar','Accept'),exact:true}).click()
      await shell.getByRole('link',{name:tr('Revisar','Review'),exact:true}).waitFor();eq(await shell.locator('.collab-studio-summary strong').allTextContents(),['1','0','1']);eq(writes.length,before+1);eq(writes.at(-1).body.accept_invite,true)
      eq(await shell.getByRole('link',{name:tr('Abrir Writer','Open Writer')}).count(),0)
      await p.addScriptTag({content:require('axe-core').source});const audit=await p.evaluate(()=>axe.run('.draft-collab-page',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));console.log(JSON.stringify({w,theme,violations:audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),incomplete:audit.incomplete.length}));eq(audit.violations.length,0)
      await t.ctx.close()
    }return
  }
  if(process.env.NOVA_QA_LEGACY==='1'){const t=await open();await seen(t,'Rascunho privado Alfa QA');await change(t,b);await t.p.waitForTimeout(1000);eq(await count(t,'Rascunho privado Alfa QA'),1);await t.ctx.close();return}
  for(const w of [320,390,1366]){status='PENDING';const t=await open(w);await seen(t,'Rascunho privado Alfa QA');await t.p.getByRole('button',{name:'Recusar',exact:true}).click();await t.p.locator('.collab-declined summary').click();await seen(t,'Convite recusado');if(w===390){await t.p.addScriptTag({content:require('axe-core').source});const scan=await t.p.evaluate(()=>axe.run('.draft-collab-page',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));eq(scan.violations.map(v=>v.id),[])}if(process.env.NOVA_QA_SCREENSHOTS){require('node:fs').mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await t.p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/studio-'+w+'.png'})}eq(await t.p.getByRole('button',{name:'Aceitar',exact:true}).count(),0);eq(await t.p.getByText('por @ · Beta reader',{exact:true}).count(),0);await change(t,b);await seen(t,'Rascunho Beta QA');eq(await count(t,'Rascunho privado Alfa QA'),0);await change(t,null);await t.p.getByRole('heading',{name:'Entre para ver suas colaborações.'}).waitFor();eq(await count(t,'Rascunho Beta QA'),0);eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await t.ctx.close()}
  oldDelay=true;const n=reads.length,d=await open();for(let i=0;i<50&&!reads.slice(n).includes(a);i++)await new Promise(r=>setTimeout(r,25));eq(reads.slice(n).includes(a),true);await change(d,b);await seen(d,'Rascunho Beta QA');await d.p.waitForTimeout(1400);eq(await count(d,'Rascunho privado Alfa QA'),0);await d.ctx.close();oldDelay=false
  status='PENDING';writeDelay=true;const t=await open();await seen(t,'Convite QA');const before=writes.length;await t.p.getByRole('button',{name:'Aceitar',exact:true}).click();for(let i=0;i<50&&writes.length===before;i++)await new Promise(r=>setTimeout(r,25));eq(writes.length,before+1);await change(t,b);await seen(t,'Rascunho Beta QA');await t.p.waitForTimeout(1400);eq(await count(t,'Convite aceito.'),0);await t.ctx.close()
 }finally{await browser?.close();app?.kill();stub.close();console.log('Collaboration studio viewer assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
