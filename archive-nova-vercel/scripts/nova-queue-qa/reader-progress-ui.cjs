const {auditAccessibilityState}=require('./accessibility-state.cjs')
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',reader='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',workId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',first='cccccccc-cccc-4ccc-accc-cccccccccccc',second='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id:reader,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:reader,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const chapter=(id,n)=>({id,work_id:workId,chapter_number:n,title:'QA capítulo '+n,content:Array.from({length:45},(_,i)=>'<p>Ficção de teste '+n+' parágrafo '+i+'. Texto longo para exercitar a rolagem do leitor.</p>').join(''),status:'PUBLISHED',word_count:500})
const payload={work:{id:workId,creator_id:'eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',title:'Obra fictícia QA',summary:'Amostra',visibility:'PUBLIC',status:'COMPLETE',rating:'GENERAL',published_at:'2026-01-01',author_username:'qa',author_display_name:'QA',fandoms:[],tags:[],chapter_count:2},chapters:[chapter(first,1),chapter(second,2)]}
let ops=[],checks=0,activeWrites=0,maxConcurrent=0,progressChapter=second,kudosCalls=0,kudosMode='on'
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p.endsWith('/toggle_kudos')){kudosCalls++;await new Promise(r=>setTimeout(r,250));if(kudosMode==='limit'){res.statusCode=400;res.end('{"message":"RATE_LIMITED","code":"P0001"}');return}res.end(kudosMode==='on'?'true':'false');return}
 if(p.endsWith('/get_work_detail')){res.end(JSON.stringify(payload));return}
 if(p.endsWith('/get_reading_progress')){await new Promise(r=>setTimeout(r,450));res.end(JSON.stringify({chapter_id:progressChapter,scroll_offset:900,progress:35}));return}
 if(p.endsWith('/record_history')||p.endsWith('/save_reading_progress')){
  let s='';for await(const c of req)s+=c
  const body=JSON.parse(s),kind=p.split('/').pop()
  ops.push({kind,...body});activeWrites++;maxConcurrent=Math.max(maxConcurrent,activeWrites)
  await new Promise(r=>setTimeout(r,250));activeWrites--;res.end('null');return
 }
 if(p.endsWith('/my_library')){res.end(JSON.stringify({entries:[{...payload.work,word_count:1000,library_state:'READING',progress:35,last_chapter_id:second}],history:[],shelves:[]}));return}
 if(p.endsWith('/get_reader_preferences')){res.end('{"theme":"LIGHT","font":"SERIF","font_size":19}');return}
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
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   await ctx.route('**/hit',r=>r.fulfill({status:204,body:''}))
   await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'))
   const page=await ctx.newPage()
   ops=[];maxConcurrent=0
   await page.goto(origin+'/works/'+workId)
   await page.getByRole('heading',{name:'QA capítulo 2',exact:true}).waitFor()
   await page.waitForTimeout(1450)
   eq(ops.filter(x=>x.kind==='record_history').map(x=>x.target_chapter).join(','),second)
   eq(maxConcurrent,1)
   eq((await page.evaluate(()=>scrollY))>=800,true)
   const before=ops.length
   await page.evaluate(()=>window.scrollTo(0,1400))
   await page.waitForTimeout(100)
   // Use the real chapter button, but prevent Playwright from scrolling to the
   // sidebar before the click (which would change the saved original position).
   await page.locator('.public-chapter-sidebar nav button').first().evaluate(el=>el.click())
   await page.getByRole('heading',{name:'QA capítulo 1',exact:true}).waitFor()
   await page.waitForTimeout(1600)
   const changed=ops.slice(before),oldSave=changed.find(x=>x.kind==='save_reading_progress'&&x.target_chapter===second)
   eq(Boolean(oldSave),true)
   eq(oldSave.scroll_y>=1200,true)
   eq(changed.filter(x=>x.kind==='record_history'&&x.target_chapter===first).length,1)
   eq(changed.findIndex(x=>x.kind==='save_reading_progress'&&x.target_chapter===second)<changed.findIndex(x=>x.kind==='record_history'&&x.target_chapter===first),true)
   eq(maxConcurrent,1)
   eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/reader-chapter-'+width+'.png'})
   await auditAccessibilityState(page,'reader-chapter-authenticated')
   // Explicit link to a different chapter never restores the previous chapter offset.
   await page.goto(origin+'/works/'+workId+'?chapter='+first)
   await page.getByRole('heading',{name:'QA capítulo 1',exact:true}).waitFor()
   await page.waitForTimeout(800)
   eq(await page.evaluate(()=>scrollY<800),true)
   // Simulate duplicate input and the authoritative server state from a second tab.
   kudosCalls=0;kudosMode='on'
   const kudos=page.locator('.reader-social-primary.kudos')
   await kudos.evaluate(el=>{el.click();el.click()})
   await page.getByText('Kudos enviado ♥',{exact:true}).waitFor();eq(kudosCalls,1);eq(await kudos.getAttribute('aria-pressed'),'true')
   kudosMode='limit';await kudos.click();await page.getByText('Muitos kudos em pouco tempo.',{exact:false}).waitFor();eq(await kudos.getAttribute('aria-pressed'),'true')
   kudosMode='off';await kudos.click();await page.getByText('Kudos removido.',{exact:true}).waitFor();eq(await kudos.getAttribute('aria-pressed'),'false');eq(kudosCalls,3)
   await page.goto(origin+'/library')
   await page.locator('.library-catalog-drawer summary').click()
   const bar=page.getByRole('progressbar',{name:'Progresso do capítulo'});await bar.waitFor()
   eq(await bar.getAttribute('aria-valuenow'),'35')
   eq(await page.locator('.library-work-card h2 a').evaluate(el=>getComputedStyle(el).textDecorationLine),'none')
   eq(await bar.getByText('35% do capítulo',{exact:true}).count(),1)
   if(width<680){
    eq(await page.locator('.library-summary').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),2)
    eq(await page.locator('.nova-write-button').evaluate(el=>getComputedStyle(el,'::after').content),'none')
    eq(await page.locator('.nova-write-button').evaluate(el=>el.getBoundingClientRect().width>=44),true)
   }
   eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/library-progress-'+width+'.png'})
   await ctx.close()
  }
  console.log('Reader progress/ordering assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
