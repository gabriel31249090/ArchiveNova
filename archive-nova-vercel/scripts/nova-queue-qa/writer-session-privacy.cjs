/** Fictional local notification accounts; no real notification data. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const did='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',cid='cccccccc-cccc-4ccc-accc-cccccccccccc'
const who=id=>id===a?'Alfa':'Beta'
const key=id=>'archive-nova:writer:cloud:'+id+':'+did+':v2',legacy='archive-nova:writer:cloud:'+did+':v1'
const draft=id=>({id:did,title:'Rascunho '+who(id)+' QA',revision:1,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),chapters:[{id:cid,title:'Capítulo QA',content_html:'<p>Texto da conta '+who(id)+' QA.</p>',position:1,revision:1,word_count:5,updated_at:new Date(0).toISOString()}]})
let delay=false,hold=false,reads=[],writes=[],checks=0
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/get_writer_draft')){reads.push(actor);if(delay&&actor===a)await sleep(1400);return actor?send(200,draft(actor)):send(403,{})}
 if(p.endsWith('/writer_workspace_state'))return send(200,{assets:[],annotations:[],versions:[],activity:[],beta_invites:[],beta_feedback:[]})
 if(p.endsWith('/save_writer_draft')){writes.push({actor,body});if(hold)await sleep(1500);return send(200,{ok:true,draft_revision:2,chapter_revision:2,updated_at:new Date().toISOString()})}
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
  async function open(width=390,id=a,seed=null){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());if(seed)await ctx.addInitScript(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),seed);await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'));const p=await ctx.newPage();await p.goto(origin+'/write/'+did);return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const text=t=>t.p.getByRole('textbox',{name:'Texto do capítulo'})
  const ready=async(t,id)=>{await text(t).waitFor();await t.p.waitForFunction(value=>document.querySelector('.story-editor-content')?.textContent.includes(value),'Texto da conta '+who(id)+' QA.')}
  const mirror=(t,id)=>t.p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null'),key(id))
  const old={version:1,draftId:did,chapterId:cid,title:'LEGADO SEM CONTA QA',chapterTitle:'Capítulo QA',content:'<p>SEGREDO LEGADO QA</p>',updatedAt:new Date().toISOString(),pendingSync:true}
  if(process.env.NOVA_QA_LEGACY==='1'){
   const t=await open();await ready(t,a);await change(t,b);await t.p.waitForTimeout(650);eq((await text(t).innerText()).includes('Alfa'),true);await t.ctx.close()
   const g=await open(390,b,{key:legacy,value:old});await text(g).waitFor();await g.p.waitForFunction(()=>document.querySelector('.story-editor-content')?.textContent.includes('SEGREDO LEGADO QA'));eq((await text(g).innerText()).includes('SEGREDO LEGADO QA'),true);await g.ctx.close();return
  }
  for(const w of [320,390,1366]){
   const t=await open(w);await ready(t,a);await t.p.evaluate(({legacy,old})=>localStorage.setItem(legacy,JSON.stringify(old)),{legacy,old})
   hold=true;await text(t).click();await t.p.keyboard.press('Control+End');await t.p.keyboard.insertText(' Alteração privada Alfa QA.');const start=writes.length;for(let i=0;i<60&&writes.length===start;i++)await sleep(30);eq(writes.at(-1)?.actor,a)
   await text(t).click();await t.p.keyboard.press('Control+End');await t.p.keyboard.insertText(' Última edição não enviada QA.')
   await change(t,b);await ready(t,b);eq((await text(t).innerText()).includes('Alfa'),false);eq((await text(t).innerText()).includes('LEGADO'),false);eq(await t.p.getByText('Há uma cópia local antiga sem identificação de conta.',{exact:false}).count(),1)
   await t.p.waitForTimeout(1700);eq(writes.slice(start).filter(x=>x.actor===b).length,0);const saved=await mirror(t,a);eq(saved?.ownerId,a);eq(saved?.pendingSync,true);eq(saved?.content.includes('Última edição não enviada QA.'),true);eq(await t.p.evaluate(k=>JSON.parse(localStorage.getItem(k)).content,legacy),old.content)
   await change(t,a);await text(t).waitFor();await t.p.waitForFunction(()=>document.querySelector('.story-editor-content')?.textContent.includes('Última edição não enviada QA.'));eq((await text(t).innerText()).includes('Última edição não enviada QA.'),true)
   await change(t,null);await t.p.getByRole('heading',{name:'Entre para abrir seu rascunho.'}).waitFor();eq(await text(t).count(),0);await t.ctx.close();hold=false
  }
  delay=true;const n=reads.length,t=await open();for(let i=0;i<60&&!reads.slice(n).includes(a);i++)await sleep(25);eq(reads.slice(n).includes(a),true);await change(t,b);await ready(t,b);await t.p.waitForTimeout(1600);eq((await text(t).innerText()).includes('Alfa'),false);await t.ctx.close()
 }finally{await browser?.close();app?.kill();stub.close();console.log('Writer viewer/mirror lifecycle assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
