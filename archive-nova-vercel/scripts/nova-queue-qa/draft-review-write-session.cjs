/** Local fictional draft/review sessions; no real manuscript or invite. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',draft='cccccccc-cccc-4ccc-accc-cccccccccccc',chapter='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)},session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)}),cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
let delayWrite=false,failWrite=false,writes=[],checks=0
const chapter2='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee'
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(code,value)=>{res.statusCode=code;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/get_draft_review')){if(!actor)return send(403,{message:'denied'});return send(200,{draft:{id:draft,title:'Rascunho QA',owner_id:a,updated_at:new Date(0).toISOString()},chapters:[{id:chapter,title:'Capítulo QA',position:1,word_count:1,content_html:actor===a?'<p>Trecho Alfa QA</p>':'<p>Trecho Beta QA</p>'},{id:chapter2,title:'Segundo capítulo QA',position:2,word_count:2,content_html:'<p>Segundo trecho fictício QA</p>'}],collaborators:[],comments:[]})}
 if(p.endsWith('/invite_draft_collaborator')||p.endsWith('/add_draft_inline_comment')||p.endsWith('/resolve_draft_inline_comment')){writes.push({actor,body,p});if(delayWrite)await new Promise(r=>setTimeout(r,1200));if(failWrite)return send(400,{message:'QA rejected'});return send(200,null)}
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
  async function open(w=390,id=a,locale='pt-BR',theme='light'){const ctx=await browser.newContext({viewport:{width:w,height:900},serviceWorkers:'block',reducedMotion:'reduce'});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());await ctx.addInitScript(({locale,theme})=>{localStorage.setItem('archive-nova:ui-locale:v1',locale);localStorage.setItem('archiveNovaTheme',theme)},{locale,theme});const p=await ctx.newPage();await p.goto(origin+'/write/'+draft+'/collaborate');return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const seen=(t,text)=>t.p.getByText(text,{exact:true}).waitFor(),count=(t,text)=>t.p.getByText(text,{exact:true}).count()
  const invite=async(t)=>{await t.p.getByPlaceholder('@username').fill('qa_beta');await t.p.getByRole('button',{name:'Enviar convite'}).click()}
  if(process.env.NOVA_QA_REVIEW_UI==='1'){
    for(const [w,locale,theme] of [[320,'en','dark'],[390,'pt-BR','light'],[768,'en','light'],[1366,'pt-BR','dark']]){
      const t=await open(w,a,locale,theme),p=t.p,en=locale==='en',tr=(pt,enText)=>en?enText:pt
      await seen(t,'Trecho Alfa QA');const shell=p.locator('.draft-review-page'),before=writes.length
      const body=shell.getByLabel(tr('Seu feedback','Your feedback'),{exact:true}),anchor=shell.getByLabel(tr('Trecho opcional','Optional excerpt'),{exact:true}),submit=shell.getByRole('button',{name:tr('Comentar','Comment'),exact:true}),tabs=shell.locator('.draft-review-layout>aside button')
      eq(await submit.isDisabled(),true);await anchor.fill('Fictional excerpt one');await body.fill('Feedback chapter one')
      eq(await shell.locator('.draft-feedback-context strong').innerText(),'Capítulo QA')
      await tabs.nth(1).click();eq(await tabs.nth(1).getAttribute('aria-pressed'),'true');eq(await body.inputValue(),'');eq(await anchor.inputValue(),'');eq(await submit.isDisabled(),true)
      await body.fill('Feedback chapter two');await tabs.nth(0).click();eq(await body.inputValue(),'Feedback chapter one');eq(await anchor.inputValue(),'Fictional excerpt one');eq(writes.length,before)
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      if(process.env.NOVA_QA_SCREENSHOTS){await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0)});await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/draft-review-'+w+'-'+theme+'.png',fullPage:true});await shell.locator('.draft-feedback').scrollIntoViewIfNeeded();await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/draft-feedback-'+w+'-'+theme+'.png'})}
      failWrite=true;await submit.click();await shell.getByText(tr('Não foi possível concluir esta ação.','Could not complete this action.'),{exact:true}).waitFor();eq(writes.at(-1).body.target_chapter,chapter);eq(writes.at(-1).body.comment_body,'Feedback chapter one');eq(await body.inputValue(),'Feedback chapter one')
      failWrite=false;await submit.click();await shell.getByText(tr('Comentário enviado.','Comment sent.'),{exact:true}).waitFor();eq(await body.inputValue(),'');await tabs.nth(1).click();eq(await body.inputValue(),'Feedback chapter two');eq(await shell.locator('.draft-feedback-context strong').innerText(),'Segundo capítulo QA');eq(writes.length,before+2)
      await p.addScriptTag({content:require('axe-core').source});const audit=await p.evaluate(()=>axe.run('.draft-review-page',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));console.log(JSON.stringify({w,theme,violations:audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),incomplete:audit.incomplete.length}));eq(audit.violations.length,0)
      await t.ctx.close()
    }return
  }
  if(process.env.NOVA_QA_LEGACY==='1'){const t=await open();await seen(t,'Trecho Alfa QA');delayWrite=true;await invite(t);for(let i=0;i<50&&!writes.length;i++)await new Promise(r=>setTimeout(r,25));await change(t,b);await seen(t,'Trecho Beta QA');await t.p.waitForTimeout(1400);eq(await count(t,'Convite enviado.'),1);await t.ctx.close();return}
  for(const w of [390,1366]){
   const t=await open(w);await seen(t,'Trecho Alfa QA');delayWrite=true;const before=writes.length;await invite(t);for(let i=0;i<50&&writes.length===before;i++)await new Promise(r=>setTimeout(r,25));eq(writes.length,before+1);eq(writes.at(-1).actor,a);await change(t,b);await seen(t,'Trecho Beta QA');await t.p.waitForTimeout(1400);eq(await count(t,'Convite enviado.'),0);eq(await count(t,'Trecho Alfa QA'),0);eq(await t.p.getByRole('button',{name:'Enviar convite'}).count(),0)
   const textarea=t.p.getByPlaceholder('Comentário, sugestão ou dúvida…');await textarea.fill('Comentário Beta QA');const n=writes.length;await t.p.getByRole('button',{name:'Comentar',exact:true}).click();for(let i=0;i<50&&writes.length===n;i++)await new Promise(r=>setTimeout(r,25));eq(writes.at(-1).actor,b);await change(t,null);await t.p.getByRole('heading',{name:'Sem acesso a este rascunho.'}).waitFor();await t.p.waitForTimeout(1400);eq(await count(t,'Trecho Beta QA'),0);await t.ctx.close()
  }
 }finally{await browser?.close();app?.kill();stub.close();console.log('Draft review mutation session assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
