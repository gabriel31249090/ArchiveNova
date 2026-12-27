const {auditAccessibilityState}=require('./accessibility-state.cjs')
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',did='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',cid='cccccccc-cccc-4ccc-accc-cccccccccccc',wid='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let revision=1,mode='changed',calls=[],checks=0,receipt=false
const eq=(a,b)=>{assert.equal(a,b);checks++}
const draft=()=>({id:did,title:'Obra de teste',revision,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),chapters:[{id:cid,title:'Capítulo agendado',content_html:'<p>Texto fictício para testar a publicação.</p>',content_json:{},word_count:6,position:1,revision,scheduled_for:new Date(Date.now()+86400000).toISOString()}]})
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p.endsWith('/get_writer_draft')){if(receipt){res.statusCode=404;res.end('{"message":"DRAFT_NOT_FOUND","code":"P0002"}');return}res.end(JSON.stringify(draft()));return}
 if(p.endsWith('/writer_publication_receipt')){res.end(JSON.stringify(receipt?wid:null));return}
 if(p.endsWith('/publish_writer_draft_checked')){let raw='';for await(const c of req)raw+=c;calls.push(JSON.parse(raw));await new Promise(r=>setTimeout(r,250));if(mode==='changed'){revision=2;res.statusCode=400;res.end('{"message":"DRAFT_CHANGED","code":"P0001"}');return}receipt=true;res.end(JSON.stringify(wid));return}
 if(p.endsWith('/public_work_cards')){res.end(JSON.stringify({id:wid,creator_id:owner,title:'Obra de teste',status:'ONGOING',rating:'GENERAL',visibility:'PUBLIC',fandoms:[],tags:[]}));return}
 if(p.endsWith('/chapters')){res.end('[]');return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [320,390,430,1366]){
   revision=1;mode='changed';calls=[];receipt=false
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'));const page=await ctx.newPage();await page.goto(origin+'/publish/'+did)
   await page.getByLabel('Título da obra').waitFor()
   await page.getByRole('button',{name:'Continuar →'}).click()
   const fandom=page.getByPlaceholder('Ex.: Harry Potter');await fandom.fill('QA Fandom');await fandom.press('Enter')
   await page.getByRole('button',{name:'Continuar →'}).click()
   await page.getByRole('button',{name:'Continuar →'}).click()
   await page.getByText('Capítulos agendados',{exact:true}).waitFor()
   await auditAccessibilityState(page,'writer-publication-review')
   const final=page.getByRole('button',{name:'Publicar obra ✦'})
   eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(width<680){await page.waitForTimeout(350);eq(await page.getByRole('link',{name:'← Voltar ao editor'}).isVisible(),true);const h=await final.evaluate(el=>({height:el.getBoundingClientRect().height,min:getComputedStyle(el).minHeight,transform:getComputedStyle(el).transform}));console.log('mobile target',width,h);eq(h.height>=43.99,true)}
   await page.evaluate(({did,cid,owner})=>localStorage.setItem('archive-nova:writer:cloud:'+owner+':'+did+':v2',JSON.stringify({version:2,ownerId:owner,draftId:did,chapterId:cid,title:'QA mirror',content:'<p>Local fictional changes</p>',pendingSync:true})),{did,cid,owner})
   await final.click();await page.getByRole('alert').filter({hasText:'não sincronizadas'}).waitFor();eq(calls.length,0)
   eq(await page.evaluate(({did,owner})=>JSON.parse(localStorage.getItem('archive-nova:writer:cloud:'+owner+':'+did+':v2')).pendingSync,{did,owner}),true)
   await page.evaluate(({did,owner})=>localStorage.removeItem('archive-nova:writer:cloud:'+owner+':'+did+':v2'),{did,owner})
   await page.evaluate(({did,cid})=>localStorage.setItem('archive-nova:writer:cloud:'+did+':v1',JSON.stringify({version:1,draftId:did,chapterId:cid,content:'<p>Legacy preserved QA</p>',pendingSync:true})),{did,cid})
   await final.click();await page.getByRole('alert').filter({hasText:'cópia local antiga'}).waitFor();eq(calls.length,0);await page.getByRole('checkbox',{name:/Reconheço que existe/}).check()
   await final.evaluate(el=>{el.click();el.click()});await page.getByRole('alert').filter({hasText:'mudou em outro dispositivo'}).waitFor()
   eq(calls.length,1);eq(calls[0].expected_revision,1)
   await final.waitFor();await page.getByText('Capítulos agendados',{exact:true}).waitFor()
   if(process.env.NOVA_QA_SCREENSHOTS){await page.locator('div.publish-schedule-review').scrollIntoViewIfNeeded();await page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-schedule-'+width+'.png'})}
   mode='ok';await page.getByRole('checkbox',{name:/Reconheço que existe/}).check();await final.click();await page.waitForURL('**/works/'+wid+'/manage?published=1')
   eq(calls.length,2);eq(calls[1].expected_revision,2);eq(await page.evaluate(did=>JSON.parse(localStorage.getItem('archive-nova:writer:cloud:'+did+':v1')).content,did),'<p>Legacy preserved QA</p>')
   // Reload the original cloud publication URL after a previously lost response.
   await page.goto(origin+'/publish/'+did);await page.waitForURL('**/works/'+wid+'/manage?published=1');eq(calls.length,2)
   await ctx.close()
  }
  console.log('Writer publication browser assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
