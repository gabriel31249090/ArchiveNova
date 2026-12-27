/** Fictional public work; all browser and API traffic stays on loopback. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),fs=require('node:fs'),assert=require('node:assert/strict'),axe=require('axe-core'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',creator='cccccccc-cccc-4ccc-accc-cccccccccccc',wid='dddddddd-dddd-4ddd-addd-dddddddddddd',cid='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',ch2='ffffffff-ffff-4fff-afff-ffffffffffff'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)},session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const story='<p>A luz da manhã atravessou o vidro do observatório. O jardim guardava o silêncio das primeiras horas.</p><p>Uma <strong>palavra importante</strong> e <em>outra em itálico</em> acompanham <span style="color:#a62639;font-family:Georgia;font-size:24px">este trecho com estilo</span>.</p><blockquote><p>Todo livro merece um lugar para viver.</p></blockquote><p>Ela fechou o caderno e guardou a pena no bolso.</p>'
const chapters=[{id:cid,work_id:wid,chapter_number:1,title:'O observatório de papel',content:story,status:'PUBLISHED',word_count:59,notes_before:'Amostra fictícia para testar leitura.',notes_after:'Fim da amostra.'},{id:ch2,work_id:wid,chapter_number:2,title:'Segunda janela',content:'<p>O segundo capítulo de teste começa aqui.</p>',status:'PUBLISHED',word_count:8}]
const detail={work:{id:wid,creator_id:creator,title:'O jardim das palavras · QA',summary:'História fictícia para demonstrar opções de leitura.',visibility:'PUBLIC',status:'ONGOING',rating:'GENERAL',published_at:'2026-01-01',author_username:'qa-author',author_display_name:'Fictional Author',language:'pt-BR',fandoms:[],tags:['Fantasia'],chapter_count:2,word_count:67,allow_comments:true},chapters}
let mode='ok',prefWrites=[],remotePrefs=null,checks=0
const eq=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++},yes=(actual,label)=>eq(Boolean(actual),true,label)
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,actor=Object.keys(tokens).find(id=>(req.headers.authorization||'').includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No synthetic session'})
 if(p.endsWith('/profiles'))return actor?send(200,{id:actor,username:'qa_reader',display_name:'QA reader',role:'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/get_work_detail'))return mode==='offline'?send(503,{message:'QA unavailable'}):send(200,detail)
 if(p.endsWith('/get_reader_preferences'))return send(200,remotePrefs)
 if(p.endsWith('/save_reader_preferences')){prefWrites.push({actor,body});return send(200,null)}
 if(p.endsWith('/get_reading_progress'))return send(200,null)
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const out=process.env.NOVA_QA_SCREENSHOTS;if(out)fs.mkdirSync(out,{recursive:true})
  async function open(width,theme,id=a,seed=null){
   const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<500?2:1,reducedMotion:'reduce',serviceWorkers:'block',colorScheme:theme})
   if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}])
   await ctx.addInitScript(({theme,id,seed})=>{localStorage.setItem('archiveNovaTheme',theme);if(!localStorage.getItem('archive-nova:ui-locale:v1'))localStorage.setItem('archive-nova:ui-locale:v1','en');if(seed&&!sessionStorage.getItem('paper-seeded')){localStorage.setItem('archive-nova:reader:paper:v1:'+(id||'guest'),JSON.stringify(seed));sessionStorage.setItem('paper-seeded','1')}},{theme,id,seed})
   const external=[];await ctx.route('**/*',r=>{const u=new URL(r.request().url());if([origin,db].includes(u.origin)||['data:','blob:'].includes(u.protocol))return r.continue();external.push(u.origin);return r.abort()})
   const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/works/'+wid);return {ctx,p,external,errors}
  }
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
   mode='ok';remotePrefs=null;prefWrites=[];const t=await open(width,theme),p=t.p,reader=p.locator('.public-chapter-paper'),rich=reader.locator('.public-reader-rich'),studio=p.locator('.nova-reader-paper-studio')
   await rich.waitFor();const original=await rich.innerText();eq(await reader.getAttribute('data-reader-paper'),'archive')
   const openStudio=async()=>{const btn=p.locator('.reader-pro-controls button').nth(2);if(await btn.getAttribute('aria-expanded')==='false')await btn.click();await studio.waitFor();if(!(await studio.evaluate(e=>e.open)))await studio.locator('summary').click()}
   const audit=async(state,scope='.nova-reader-paper-studio')=>{
    await p.evaluate(()=>document.activeElement?.blur());await p.locator(scope).evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await p.waitForTimeout(120);await p.evaluate(axe.source)
    const result=await p.evaluate(async sel=>{const r=await window.axe.run(document.querySelector(sel),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {v:r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.length}},scope)
    console.log('PAPER AXE',width,theme,state,JSON.stringify(result));eq(result.v.length,0);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);if(out)await p.screenshot({path:out+'/paper-'+width+'-'+theme+'-'+state+'.png',animations:'disabled'})
   }
   await openStudio();eq(await studio.getByRole('button',{name:'Archive',exact:true}).getAttribute('aria-pressed'),'true')
   await studio.getByRole('button',{name:'Parchment',exact:true}).focus();await p.keyboard.press('Enter');eq(await reader.getAttribute('data-reader-paper'),'parchment');eq(await reader.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(234, 216, 184)');eq(await rich.innerText(),original)
   await studio.getByLabel('Texture',{exact:true}).selectOption('linen');await studio.getByLabel('Intensity',{exact:true}).selectOption('2')
   eq(await reader.getAttribute('data-reader-texture'),'linen');yes(await reader.evaluate(e=>getComputedStyle(e).backgroundImage.includes('repeating-linear-gradient')),'texture rendered')
   await studio.getByLabel('Typeface',{exact:true}).selectOption('bookish');yes(await rich.evaluate(e=>getComputedStyle(e).fontFamily.includes('Palatino')),'font stack applied');eq(await studio.locator('.nova-paper-preview').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(234, 216, 184)')
   eq(prefWrites.length,0);await audit('studio-en')
   await reader.evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await p.waitForTimeout(100);if(out)await p.screenshot({path:out+'/paper-'+width+'-'+theme+'-parchment.png',animations:'disabled'})
   await studio.getByRole('button',{name:'Custom',exact:true}).click();await studio.getByLabel(/Background color/).fill('#777777');await studio.getByLabel(/Text color/).fill('#777777')
   eq(await reader.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(119, 119, 119)');eq(await rich.evaluate(e=>getComputedStyle(e).color),'rgb(0, 0, 0)');eq(await reader.getAttribute('data-reader-texture'),'smooth');yes(await studio.getByText(/Text was adjusted for readability/).isVisible());yes(await studio.getByText(/Texture is paused/).isVisible())
   await studio.getByLabel(/Background color/).fill('#d5eff5');await studio.getByLabel(/Text color/).fill('#102030')
   eq(await rich.evaluate(e=>getComputedStyle(e).color),'rgb(16, 32, 48)');eq(await reader.getAttribute('data-reader-texture'),'linen');yes(await studio.getByText(/Text color retained/).isVisible())
   const authored=rich.getByText('este trecho com estilo',{exact:true});eq(await authored.evaluate(e=>getComputedStyle(e).color),'rgb(166, 38, 57)')
   await studio.getByRole('checkbox',{name:/Use my colors and typeface/}).check();eq(await authored.evaluate(e=>getComputedStyle(e).color),'rgb(16, 32, 48)');yes(await authored.evaluate(e=>getComputedStyle(e).fontFamily.includes('Palatino')));eq(await rich.innerText(),original);yes(await rich.locator('strong').first().evaluate(e=>Number(getComputedStyle(e).fontWeight)>=600))
   await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await studio.getByText('Meu papel e tipografia',{exact:true}).waitFor();eq(await reader.getAttribute('data-reader-paper'),'custom');eq(await studio.getByLabel(/Cor do fundo/).inputValue(),'#d5eff5');await audit('custom-pt');await audit('custom-reading','.public-chapter-paper');if(width===390){await p.emulateMedia({forcedColors:'active'});eq(await reader.evaluate(e=>getComputedStyle(e).backgroundImage),'none');await p.emulateMedia({forcedColors:'none'});eq(await reader.getAttribute('data-reader-paper'),'custom')}
   const key='archive-nova:reader:paper:v1:'+a
   eq(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).customBackground,key),'#d5eff5');eq(prefWrites.length,0)
   await p.reload();await rich.waitFor();eq(await reader.getAttribute('data-reader-paper'),'custom');eq(await reader.getAttribute('data-reader-typeface'),'bookish');eq(await reader.getAttribute('data-reader-override'),'true')
   await p.locator('.public-chapter-sidebar nav button').nth(1).click();await p.getByText('O segundo capítulo de teste começa aqui.',{exact:true}).waitFor();eq(await reader.getAttribute('data-reader-paper'),'custom');await p.locator('.public-chapter-sidebar nav button').first().click();await rich.getByText(/A luz da manhã/).waitFor();eq(await rich.innerText(),original)
   await openStudio();await studio.getByRole('button',{name:'Restaurar papel Archive'}).click();eq(await reader.getAttribute('data-reader-paper'),'archive');eq(await reader.getAttribute('data-reader-texture'),'smooth');eq(await reader.getAttribute('data-reader-typeface'),'default');eq(await reader.getAttribute('data-reader-override'),'false');eq(await authored.evaluate(e=>getComputedStyle(e).color),'rgb(166, 38, 57)')
   for(const loc of [studio.getByRole('button',{name:'Marfim',exact:true}),studio.getByLabel('Textura',{exact:true}),studio.getByRole('button',{name:'Restaurar papel Archive'})])yes(await loc.evaluate(e=>e.getBoundingClientRect().height>=44))
   await studio.getByRole('button',{name:'Meia-noite',exact:true}).click();await change(t,b);await rich.waitFor();await p.waitForFunction(()=>document.querySelector('.public-chapter-paper')?.dataset.readerPaper==='archive');eq(await reader.getAttribute('data-reader-paper'),'archive');await change(t,a);await p.waitForFunction(()=>document.querySelector('.public-chapter-paper')?.dataset.readerPaper==='midnight');eq(await rich.innerText(),original)
   await change(t,null);await p.waitForFunction(()=>document.querySelector('.public-chapter-paper')?.dataset.readerPaper==='archive');eq(prefWrites.length,0);eq(t.errors.length,0);eq(t.external.length,0)
   await t.ctx.close();console.log('PAPER',width,theme,'OK')
  }
  // Invalid local data is normalized. New device-only settings persist offline; base reader RPC stays unchanged.
  remotePrefs={theme:'LIGHT',font:'SANS',font_size:20,line_height:'1.9',width:780,focus:false};mode='ok'
  const t=await open(390,'light',null,{palette:'not-a-palette',texture:'unknown',strength:99,font:'unknown',customBackground:'not-a-color',customInk:'bad',overrideAuthor:'yes'})
  const p=t.p,reader=p.locator('.public-chapter-paper'),rich=reader.locator('.public-reader-rich')
  await rich.waitFor();eq(await reader.getAttribute('data-reader-paper'),'archive');eq(await reader.getAttribute('data-reader-texture'),'smooth');eq(await reader.getAttribute('data-reader-typeface'),'default');eq(await reader.getAttribute('data-reader-override'),'false')
  await p.locator('.reader-pro-controls button').nth(2).click();const s=p.locator('.nova-reader-paper-studio');await s.locator('summary').click();await s.getByRole('button',{name:'Sage',exact:true}).click();await p.locator('.reader-pro-panel > label select').first().selectOption('SEPIA');await p.locator('.reader-pro-controls button').nth(1).click();eq(await rich.evaluate(e=>getComputedStyle(e).fontSize),'20px')
  await p.getByRole('button',{name:'Save offline'}).click();await p.waitForFunction(k=>Boolean(localStorage.getItem(k)),'archive-nova:offline-work:'+wid+':v2')
  mode='offline';await t.ctx.route(db+'/rest/v1/rpc/get_work_detail',r=>r.abort('failed'));await p.reload();await p.getByText('Offline reading',{exact:true}).waitFor({timeout:45000});await rich.waitFor();eq(await reader.getAttribute('data-reader-paper'),'sage');eq(await p.locator('.reader-pro').evaluate(e=>e.classList.contains('reader-theme-sepia')),true);eq(await rich.evaluate(e=>getComputedStyle(e).fontSize),'20px');eq(t.external.length,0);await t.ctx.close()
  mode='ok';const auth=await open(390,'light',a);await auth.p.locator('.public-reader-rich').waitFor();eq(await auth.p.locator('.public-reader-rich').evaluate(e=>getComputedStyle(e).fontSize),'20px');eq(await auth.p.locator('.public-reader-rich').evaluate(e=>getComputedStyle(e).lineHeight),'38px')
  const before=prefWrites.length;await auth.p.locator('.reader-pro-controls button').nth(1).click();await new Promise(r=>setTimeout(r,300));eq(prefWrites.length,before+1);eq(prefWrites.at(-1).body.next_font_size,21);eq(Object.keys(prefWrites.at(-1).body).sort(),['next_focus','next_font','next_font_size','next_line_height','next_theme','next_width']);await auth.ctx.close()
  console.log('PASS',checks,'reader paper studio assertions')
 }finally{await browser?.close();app?.kill();stub.closeAllConnections();stub.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
