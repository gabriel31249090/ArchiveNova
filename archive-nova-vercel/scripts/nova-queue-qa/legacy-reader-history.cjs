const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',reader='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',workId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',first='cccccccc-cccc-4ccc-accc-cccccccccccc',second='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id:reader,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:reader,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const chapter=(id,n)=>({id,work_id:workId,chapter_number:n,title:'Capítulo QA '+n,content:'<p>Conteúdo fictício '+n+'</p>',status:'PUBLISHED',word_count:4})
const work={id:workId,creator_id:'eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',title:'Obra QA legado',summary:'Amostra',visibility:'PUBLIC',status:'COMPLETE',rating:'GENERAL',published_at:'2026-01-01',author_username:'qa_author',author_display_name:'QA Author',fandoms:[],tags:[],chapter_count:2,word_count:8,total_count:1}
const payload={work,chapters:[chapter(first,1),chapter(second,2)]}
let ops=[],checks=0,activeWrites=0,maxConcurrent=0,history=[],resume=null,invalid=false,kudosCalls=0,kudosMode='on'
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p.endsWith('/profiles')){res.end(JSON.stringify({id:reader,username:'qa_reader',display_name:'QA Reader',role:'USER',status:'ACTIVE'}));return}
 if(p.endsWith('/toggle_kudos')){kudosCalls++;await new Promise(r=>setTimeout(r,250));work.kudosed=kudosMode==='on';res.end(JSON.stringify(work.kudosed));return}
 if(p.endsWith('/get_work_detail')){res.end(JSON.stringify(invalid?[]:payload));return}
 if(p.endsWith('/get_reading_progress')){res.end(JSON.stringify(resume?{chapter_id:resume}:{}));return}
 if(p.endsWith('/search_works')){res.end(JSON.stringify([work]));return}
 if(p.endsWith('/my_history')){res.end(JSON.stringify(history));return}
 if(p.endsWith('/platform_stats')){res.end('{"works":1,"users":1,"fandoms":0,"words":8}');return}
 if(p.endsWith('/record_history')){
  let s='';for await(const c of req)s+=c
  ops.push(JSON.parse(s));activeWrites++;maxConcurrent=Math.max(maxConcurrent,activeWrites)
  await new Promise(r=>setTimeout(r,350));history=[work];resume=ops.at(-1).target_chapter;activeWrites--;res.end('null');return
 }
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [390,1366]){
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   await ctx.route('**/hit',r=>r.fulfill({status:204,body:''}))
   const page=await ctx.newPage();ops=[];maxConcurrent=0;history=[];resume=null;invalid=false
   await page.goto(origin+'/explore?auth=login')
   await page.locator('.auth-dialog[open]').waitFor()
   await page.getByRole('heading',{name:'QA Reader',exact:true}).waitFor()
   await page.locator('.auth-dialog').getByRole('button',{name:'Fechar',exact:true}).click()
   await page.getByRole('button',{name:'Abrir Obra QA legado'}).first().click()
   const modal=page.locator('.reader-dialog[open]');await modal.waitFor()
   await modal.getByText('Conteúdo fictício 1',{exact:true}).waitFor()
   kudosCalls=0;kudosMode='on';const kudos=modal.getByRole('button',{name:'Dar kudos'})
   await kudos.evaluate(el=>{el.click();el.click()})
   await page.getByText('Kudos enviado.',{exact:true}).waitFor();await page.waitForTimeout(400)
   eq(kudosCalls,1);eq(await kudos.getAttribute('aria-pressed'),'true')
   kudosMode='off';await kudos.click();await page.getByText('Kudos removido.',{exact:true}).waitFor();await page.waitForTimeout(400)
   eq(kudosCalls,2);eq(await kudos.getAttribute('aria-pressed'),'false')
   await modal.locator('.chapter-nav select').selectOption(second)
   await modal.getByText('Conteúdo fictício 2',{exact:true}).waitFor()
   await page.waitForTimeout(1100)
   eq(ops.map(x=>x.target_chapter).join(','),[first,second].join(','))
   eq(maxConcurrent,1)
   // Switch again and quickly enter History; a pending mutation must finish
   // before reading the history list.
   await modal.locator('.chapter-nav select').selectOption(first)
   await modal.getByRole('button',{name:'Fechar',exact:true}).click()
   if(width<800) await page.getByRole('button',{name:'Abrir menu',exact:true}).click()
   await page.getByRole('button',{name:'Histórico',exact:true}).click()
   await page.locator('.view.active').getByRole('button',{name:'Abrir Obra QA legado'}).waitFor()
   eq(ops.map(x=>x.target_chapter).join(','),[first,second,first].join(','))
   eq(maxConcurrent,1)
   eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   resume=second
   await page.locator('.view.active').getByRole('button',{name:'Abrir Obra QA legado'}).click()
   await modal.getByText('Conteúdo fictício 2',{exact:true}).waitFor()
   await page.waitForTimeout(500)
   eq(ops.at(-1).target_chapter,second)
   await modal.getByRole('button',{name:'Fechar',exact:true}).click()
   invalid=true;const before=ops.length
   await page.locator('.view.active').getByRole('button',{name:'Abrir Obra QA legado'}).click()
   await page.getByText('Não foi possível abrir essa obra.',{exact:true}).waitFor()
   eq(await modal.count(),0);eq(ops.length,before)
   await ctx.close()
  }
  console.log('Legacy reader history mock assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
