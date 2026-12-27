const {chromium}=require('playwright'),{spawn}=require('child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3102',db=process.env.NOVA_QA_DRAFT_BACKEND||'http://127.0.0.1:3101',viewer='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',draft='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',chapter='cccccccc-cccc-4ccc-accc-cccccccccccc'
const user={id:viewer,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:viewer,aud:'authenticated',role:'authenticated',session_id:draft,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const payload={draft:{id:draft,title:'QA private draft',owner_id:viewer,updated_at:new Date().toISOString()},chapters:[{id:chapter,title:'QA chapter',position:1,word_count:1,content_html:'<p>Fictional private manuscript marker</p>'}],collaborators:[],comments:[{id:'qa-comment',chapter_id:chapter,author_id:viewer,username:'qa',display_name:'QA',anchor_text:null,body:'Fictional private feedback marker',status:'OPEN',created_at:new Date().toISOString()}]}
let state='allowed',checks=0,delayedRequests=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const path=new URL(req.url,db).pathname;res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(path==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(path==='/rest/v1/rpc/get_draft_review'){
   const snapshot=state
   if(snapshot==='delayed-allowed'){delayedRequests++;await new Promise(r=>setTimeout(r,800))}
   if(snapshot==='denied-error'){res.statusCode=403;res.end(JSON.stringify({message:'NO_ACCESS',code:'42501'}));return}
   res.end(JSON.stringify(snapshot==='denied-null'?null:snapshot==='wrong-draft'?{...payload,draft:{...payload.draft,id:chapter}}:payload));return
 }
 if(path==='/rest/v1/rpc/resolve_draft_inline_comment'){res.statusCode=403;state='denied-null';res.end(JSON.stringify({message:'NO_ACCESS',code:'42501'}));return}
 if(path==='/rest/v1/profiles'){res.end(JSON.stringify({username:'qa',display_name:'QA',role:'USER'}));return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(Number(new URL(db).port),'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [390,1280]){
   state='allowed'
   const ctx=await browser.newContext({viewport:{width,height:844}})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   await ctx.addInitScript(()=>localStorage.setItem("archive-nova:ui-locale:v1","pt-BR"));const page=await ctx.newPage();await page.goto(origin+'/write/'+draft+'/collaborate')
   const text=page.getByText('Fictional private manuscript marker',{exact:true}),feedback=page.getByText('Fictional private feedback marker',{exact:true})
   const denied=page.getByRole('heading',{name:'Sem acesso a este rascunho.'})
   const focus=()=>page.evaluate(()=>window.dispatchEvent(new Event('focus')))
   const clear=async()=>{await denied.waitFor();eq(await text.count(),0);eq(await feedback.count(),0)}
   await text.waitFor();eq(await feedback.count(),1)
   state='denied-null';await focus();await clear()
   state='allowed';await focus();await text.waitFor();eq(await feedback.count(),1)
   state='denied-error';await focus();await clear()
   state='wrong-draft';await focus();await clear()
   state='allowed';await focus();await text.waitFor()
   // An older successful response cannot reintroduce data after a newer denial.
   const beforeDelayed=delayedRequests;state='delayed-allowed';const started=page.waitForRequest(r=>r.url().includes('/rpc/get_draft_review'))
   await focus();await started;for(let attempt=0;attempt<20&&delayedRequests===beforeDelayed;attempt++)await new Promise(r=>setTimeout(r,20));eq(delayedRequests,beforeDelayed+1);eq(await text.count(),0)
   state='denied-null';await focus();await clear()
   await page.waitForTimeout(1100);eq(await text.count(),0)
   state='allowed';await focus();await text.waitFor()
   await page.getByRole('button',{name:'Resolver',exact:true}).click();await clear()
   await ctx.close()
  }
  console.log('Draft review privacy browser assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
