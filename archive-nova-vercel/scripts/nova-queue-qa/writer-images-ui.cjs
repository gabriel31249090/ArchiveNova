const {auditModal}=require('./modal-accessibility.cjs')
const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',did='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',cid='cccccccc-cccc-4ccc-accc-cccccccccccc',wid='dddddddd-dddd-4ddd-addd-dddddddddddd'
const image=Buffer.from(readFileSync(require('node:path').join(__dirname,'fixtures/writer-qa-image.b64'),'utf8'),'base64')
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let html='',revision=1,uploads=[],saveCalls=0,mode='allow',checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const initial='<p>Uma narrativa fictícia sobre uma viagem pelas montanhas. Esta amostra permite observar o texto ao redor da ilustração.</p><p>A segunda parte contém outro parágrafo para testar a edição do capítulo.</p>'
const chapter=()=>({id:cid,work_id:wid,title:'Capítulo de teste',content_html:html,content:html,content_json:{},word_count:22,position:1,chapter_number:1,revision,status:'PUBLISHED',updated_at:new Date().toISOString()})
const draft=()=>({id:did,title:'Obra ilustrada QA',revision,created_at:new Date(0).toISOString(),updated_at:new Date().toISOString(),chapters:[chapter()]})
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p.endsWith('/get_writer_draft')){res.end(JSON.stringify(draft()));return}
 if(p.endsWith('/writer_workspace_state')){res.end(JSON.stringify({assets:[],annotations:[],versions:[],activity:[],beta_invites:[],beta_feedback:[]}));return}
 if(p.endsWith('/save_writer_draft')){let raw='';for await(const c of req)raw+=c;const data=JSON.parse(raw);html=data.next_content_html;revision++;saveCalls++;res.end(JSON.stringify({ok:true,conflict:false,draft_revision:revision,chapter_revision:revision,updated_at:new Date().toISOString()}));return}
 if(p.includes('/storage/v1/object/')&&p.includes('/writer-media-private/')){
  if(req.method==='POST'){let size=0;for await(const c of req)size+=c.length;uploads.push({path:p,size});res.end(JSON.stringify({Key:p.split('/object/')[1]}));return}
  if(mode==='deny'){res.statusCode=403;res.end('{"message":"Denied"}');return}
  res.setHeader('Content-Type','image/webp')
  res.end(mode==='invalid'?Buffer.from('<script>QA</script>'):mode==='oversize'?Buffer.alloc(1024*1024+1):image);return
 }
 if(p.endsWith('/get_work_detail')){res.end(JSON.stringify({work:{id:wid,creator_id:owner,title:'Obra ilustrada QA',summary:'Teste de layout',visibility:'PUBLIC',status:'ONGOING',rating:'GENERAL',published_at:'2026-01-01',author_username:'qa',author_display_name:'QA',fandoms:[],tags:[],chapter_count:1},chapters:[chapter()]}));return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser,fixture
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3109);browser=await engine.launch()
  if(process.env.NOVA_QA_IMPORT_LOCALE==='1'){
   const dir=process.env.NOVA_QA_SCREENSHOTS
   for(const [width,theme] of [[320,'light'],[390,'dark'],[1366,'light'],[1366,'dark']])for(const cloud of [false,true]){
    html=initial;revision=1;uploads=[];saveCalls=0;mode='allow';let scenario='error',release
    const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    await ctx.addInitScript(theme=>{localStorage.setItem('archiveNovaTheme',theme);localStorage.setItem('archive-nova:ui-locale:v1','en')},theme)
    if(cloud)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}])
    await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
    await ctx.route('**/api/import-document',async r=>{await new Promise(ok=>{release=ok});await r.fulfill({status:scenario==='error'?413:200,contentType:'application/json',body:JSON.stringify(scenario==='error'?{error:'O arquivo excede o limite de 4 MB. Divida o documento em partes menores.'}:{name:'Amostra-qa.txt',title:'Título fictício',preview:'Fictional imported chapter QA.',html:'<p>Fictional imported chapter QA.</p>',words:1234,characters:5678,warnings:['RTF é importado como texto limpo; parte da formatação pode ser simplificada.']})})})
    const p=await ctx.newPage();await p.goto(fixture.origin+(cloud?'/write/'+did:'/write'))
    const box=p.locator('.tiptap[contenteditable=true]'),file=p.locator('input.writer-hidden-input')
    await box.waitFor();if(cloud)await box.getByText('A segunda parte contém outro parágrafo para testar a edição do capítulo.',{exact:true}).waitFor()
    await box.click();await box.press('Control+a');await box.press('Backspace');await box.pressSequentially('Original QA QA text')
    const before=await box.innerText();eq(before,'Original QA QA text')
    const open=async(language)=>{release=null;await file.setInputFiles({name:'qa.rtf',mimeType:'application/rtf',buffer:Buffer.from('Fictional sample')});const dialog=p.getByRole('dialog');await dialog.waitFor();await dialog.getByText(language==='en'?'Reading your file…':'Lendo seu arquivo…',{exact:true}).waitFor();for(let i=0;i<100&&!release;i++)await p.waitForTimeout(20);assert(release);release();return dialog}
    let dialog=await open('en');await dialog.getByText('The file exceeds the 4 MB limit. Split the document into smaller parts.',{exact:true}).waitFor();eq(await dialog.getByRole('button',{name:'Import into editor →'}).isDisabled(),true);await dialog.getByRole('button',{name:'Close',exact:true}).click();await dialog.waitFor({state:'hidden'});eq(await box.innerText(),before)
    scenario='success';dialog=await open('en');await dialog.getByText('Amostra-qa.txt',{exact:true}).waitFor();eq(await dialog.getByText('1,234',{exact:true}).count(),1);eq(await dialog.getByText('5,678',{exact:true}).count(),1);eq(await dialog.getByText('Título fictício',{exact:true}).count(),1);eq(await dialog.getByText('RTF is imported as clean text; some formatting may be simplified.',{exact:true}).count(),1);eq(await dialog.getByText('Fictional imported chapter QA.',{exact:true}).count(),1)
    if(dir)await p.screenshot({path:dir+'/import-en-'+width+'-'+theme+'-'+cloud+'.png'})
    await dialog.getByRole('radio',{name:/Append/}).check();await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await dialog.waitFor({state:'hidden'});eq(await box.innerText(),before)
    await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();dialog=await open('pt');await dialog.getByText('Amostra-qa.txt',{exact:true}).waitFor();eq(await dialog.getByText('1.234',{exact:true}).count(),1);eq(await dialog.getByText('5.678',{exact:true}).count(),1);eq(await dialog.getByText('Título fictício',{exact:true}).count(),1);eq(await dialog.getByText('RTF é importado como texto limpo; parte da formatação pode ser simplificada.',{exact:true}).count(),1)
    await dialog.getByRole('radio',{name:/Inserir no final/}).check();await dialog.getByRole('button',{name:'Importar para o editor →'}).click();await dialog.waitFor({state:'hidden'});await box.getByText('Fictional imported chapter QA.',{exact:true}).waitFor();eq((await box.innerText()).includes(before),true);eq(uploads.length,0)
    await box.focus();await p.keyboard.press('Control+f');const find=p.getByRole('search',{name:'Localizar e substituir'}),query=find.getByRole('textbox',{name:'Localizar'});await query.waitFor();await query.fill('QA');eq(await find.locator('.writer-find-row>span').textContent(),'0/3');const replacement=find.getByRole('textbox',{name:'Substituir por'});await replacement.fill('Nova')
    await p.getByRole('button',{name:'English',exact:true}).click();const f=p.getByRole('search',{name:'Find and replace'});await f.waitFor();eq(await f.getByRole('textbox',{name:'Find',exact:true}).inputValue(),'QA');eq(await f.getByRole('textbox',{name:'Replace with',exact:true}).inputValue(),'Nova');eq(await f.getByRole('button',{name:'Replace all'}).isEnabled(),true);eq(await f.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
    if(width===320||width===390){await p.evaluate(require('axe-core').source);const audit=await p.evaluate(async()=>{const a=await window.axe.run(document.querySelector('.writer-find-panel'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),incomplete:a.incomplete.length}});console.log({width,theme,cloud,audit:JSON.stringify(audit)});eq(audit.violations.length,0)}
    if(dir)await p.screenshot({path:dir+'/find-en-'+width+'-'+theme+'-'+cloud+'.png'})
    await f.getByRole('button',{name:'Replace all'}).click();await p.waitForFunction(()=>document.querySelector('.tiptap').innerText.includes('Original Nova Nova text'));eq((await box.innerText()).includes('Fictional imported chapter Nova.'),true)
    await f.getByRole('textbox',{name:'Replace with',exact:true}).focus();await p.keyboard.press('Escape');await f.waitFor({state:'hidden'});eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await ctx.close()
   }
   console.log('Writer import locale, preview, append and search assertions:',checks);return
  }
  if(process.env.NOVA_QA_PUBLIC_IMPORT_ERRORS==='1'){
   const baseline=process.env.NOVA_QA_EXPECT_LEGACY==='1',marker='QA_FICTIONAL_PROVIDER_DETAIL',generic='Não foi possível importar esse arquivo. Tente novamente.'
   for(const theme of baseline?['light']:['light','dark'])for(const width of baseline?[390]:[320,1366])for(const cloud of baseline?[true]:[true,false]){
    html=initial;revision=1;uploads=[];saveCalls=0;mode='allow';let scenario='unexpected',calls=0
    const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme})
    await ctx.addInitScript(theme=>(localStorage.setItem('archiveNovaTheme',theme),localStorage.setItem('archive-nova:ui-locale:v1','pt-BR')),theme)
    if(cloud)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}])
    await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
    await ctx.route('**/api/import-document',r=>{calls++;if(scenario==='malformed')return r.fulfill({status:502,contentType:'text/plain',body:marker});return r.fulfill({status:scenario==='known'?413:503,contentType:'application/json',body:JSON.stringify({error:scenario==='known'?'O arquivo excede o limite de 4 MB. Divida o documento em partes menores.':marker})})})
    const page=await ctx.newPage();await page.goto(fixture.origin+(cloud?'/write/'+did:'/write'))
    const box=page.getByRole('textbox',{name:'Texto do capítulo'});await box.waitFor();if(!cloud)await box.fill('Texto local fictício preservado QA')
    const before=await box.innerText(),input=page.locator('input.writer-hidden-input'),dialog=page.locator('.writer-import-modal')
    const cases=baseline?[['unexpected',marker]]:[['unexpected',generic],['malformed',generic],['known','O arquivo excede o limite de 4 MB. Divida o documento em partes menores.']]
    for(const [kind,expected] of cases){scenario=kind;await input.setInputFiles({name:'qa-fictional.txt',mimeType:'text/plain',buffer:Buffer.from('Amostra fictícia.')});await dialog.locator('.writer-import-error p').waitFor();eq(await dialog.locator('.writer-import-error p').innerText(),expected);if(!baseline)eq(await dialog.getByText(marker,{exact:false}).count(),0);eq(await dialog.getByRole('button',{name:'Importar para o editor →'}).isDisabled(),true);if(!baseline&&kind==='known'){await page.evaluate(require('axe-core').source);const audit=await page.evaluate(async()=>{const a=await window.axe.run(document.querySelector('.writer-import-modal'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:a.incomplete.reduce((n,v)=>n+v.nodes.length,0)}});console.log(JSON.stringify({width,theme,cloud,audit}));eq(audit.violations.length,0);eq(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'import-error-'+theme+'-'+width+'-'+(cloud?'cloud':'local')+'.png')})};await dialog.getByRole('button',{name:'Fechar',exact:true}).click();eq(await box.innerText(),before)}
    eq(calls,cases.length);eq(uploads.length,0);await ctx.close()
   }
   console.log('Writer public import message/unchanged text assertions:',checks,'; baseline',baseline);return
  }
  if(process.env.NOVA_QA_COLOR_INPUT==='1'){
   // A mock picker records keyboard activation without opening the host OS dialog.
   for(const [width,theme] of [[320,'light'],[1366,'dark']])for(const cloud of [false,true]){
    html=initial;revision=1;uploads=[];saveCalls=0;mode='allow';const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    await ctx.addInitScript(theme=>{(localStorage.setItem('archiveNovaTheme',theme),localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'));window.qaColorPickers=0;const native=HTMLInputElement.prototype.showPicker;HTMLInputElement.prototype.showPicker=function(){if(this.type==='color'){window.qaColorPickers++;return}return native?.call(this)}},theme)
    if(cloud)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
    const p=await ctx.newPage();await p.goto(fixture.origin+(cloud?'/write/'+did:'/write'));const box=p.getByRole('textbox',{name:'Texto do capítulo'});await box.waitFor();await box.fill('Texto fictício de cor QA.');await box.press('Control+a')
    if(width<=900)await p.locator('.writer-more-tools-button').click()
    const color=p.getByRole('button',{name:'Cor do texto',exact:true});await color.focus();await color.press('Enter');eq(await p.evaluate(()=>window.qaColorPickers),1)
    const native=p.locator('.writer-color-tool input').first();eq(await native.getAttribute('type'),'color');eq(await native.getAttribute('tabindex'),'-1')
    if(engine.name==='chromium'){await native.fill('#d25575',{force:true});await p.waitForFunction(()=>document.querySelector('.tiptap span[style*="color:"]'));eq((await box.innerText()).includes('Texto fictício de cor QA.'),true);eq(await p.locator('.writer-color-tool input').first().inputValue(),'#d25575')}
    await ctx.close()
   }
   console.log('Writer color picker keyboard and value assertions:',checks,'engine',engine.name);return
  }
  if(process.env.NOVA_QA_TOOLBAR_LOCALE==='1'){
   const dir=process.env.NOVA_QA_SCREENSHOTS
   for(const [width,theme] of [[320,'light'],[390,'dark'],[1366,'light'],[1366,'dark']])for(const cloud of [false,true]){
    html=initial;revision=1;uploads=[];saveCalls=0;mode='allow'
    const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    await ctx.addInitScript(theme=>{localStorage.setItem('archiveNovaTheme',theme);localStorage.setItem('archive-nova:ui-locale:v1','en')},theme)
    if(cloud)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}])
    await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
    const p=await ctx.newPage();await p.goto(fixture.origin+(cloud?'/write/'+did:'/write'))
    const box=p.locator('.tiptap[contenteditable=true]'),bar=p.locator('.writer-toolbar-v5'),toggle=bar.locator('.writer-more-tools-button')
    await box.waitFor();await p.getByRole('toolbar',{name:'Formatting tools'}).waitFor()
    const text='Fictional manuscript QA'
    if(cloud)await box.getByText('A segunda parte contém outro parágrafo para testar a edição do capítulo.',{exact:true}).waitFor()
    await box.click();await box.press('Control+a');await box.press('Backspace');await box.pressSequentially(text);await p.waitForTimeout(550);await box.press('Control+a');await bar.getByRole('button',{name:'Bold B'}).click()
    await p.waitForFunction(()=>document.querySelector('.tiptap strong'))
    eq(await box.innerText(),text);eq(await bar.getByRole('button',{name:'Bold B'}).getAttribute('aria-pressed'),'true')
    eq(await bar.getByRole('button',{name:'Insert image'}).isVisible(),true)
    if(width<=900){await toggle.click();await bar.getByRole('button',{name:'Highlight color'}).waitFor();eq(await bar.getByRole('button',{name:'Text color'}).evaluate(el=>el.getBoundingClientRect().height>=44),true);eq(await toggle.getAttribute('aria-expanded'),'true');await bar.getByRole('button',{name:'Text color'}).focus();await p.keyboard.press('Escape');eq(await toggle.getAttribute('aria-expanded'),'false');eq(await toggle.evaluate(el=>el===document.activeElement),true)}
    const trigger=bar.getByRole('button',{name:'Writing templates'});await trigger.click();let dialog=p.getByRole('dialog',{name:'Writing templates'});await dialog.waitFor()
    await dialog.getByRole('button',{name:/Narrative scene/}).click();eq(await dialog.getByRole('article',{name:'Template preview'}).getByText('Scene title',{exact:true}).count(),1)
    if(dir)await p.screenshot({path:dir+'/template-en-'+width+'-'+theme+'-'+cloud+'.png'})
    await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await dialog.waitFor({state:'hidden'});eq(await box.innerText(),text)
    await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await p.getByRole('toolbar',{name:'Ferramentas de formatação'}).waitFor()
    eq(await box.innerText(),text);eq(await box.locator('strong').count(),1);eq(await bar.getByRole('button',{name:'Inserir imagem'}).isVisible(),true)
    await bar.getByRole('button',{name:/Desfazer/}).click();await p.waitForFunction(()=>!document.querySelector('.tiptap strong'));eq(await box.innerText(),text)
    await bar.getByRole('button',{name:/Refazer/}).click();await p.waitForFunction(()=>document.querySelector('.tiptap strong'));eq(await box.innerText(),text)
    await bar.getByRole('button',{name:'Modelos de escrita'}).click();dialog=p.getByRole('dialog',{name:'Modelos de escrita'});await dialog.waitFor()
    await dialog.getByRole('button',{name:/Cena narrativa/}).click();eq(await dialog.getByRole('article',{name:'Prévia do modelo'}).getByText('Título da cena',{exact:true}).count(),1)
    await dialog.getByRole('button',{name:'Inserir modelo'}).click();await dialog.waitFor({state:'hidden'});await box.getByText('Título da cena',{exact:true}).waitFor();eq((await box.innerText()).includes(text),true)
    if(width<=900)await toggle.click()
    eq(await bar.getByRole('button',{name:'Cor do marca-texto'}).isVisible(),true);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);eq(uploads.length,0)
    if(dir)await p.screenshot({path:dir+'/toolbar-pt-'+width+'-'+theme+'-'+cloud+'.png'})
    await ctx.close()
   }
   console.log('Writer locale, history and template checks:',checks);return
  }
  if(process.env.NOVA_QA_TOOLBAR_FOCUS==='1'){
   const baseline=process.env.NOVA_QA_EXPECT_LEGACY==='1'
   for(const [width,theme] of baseline?[[320,'dark']]:[[320,'light'],[390,'dark'],[1366,'light'],[1366,'dark']])for(const cloud of [false,true]){
    html=initial;revision=1;uploads=[];saveCalls=0;mode='allow';const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    await ctx.addInitScript(theme=>(localStorage.setItem('archiveNovaTheme',theme),localStorage.setItem('archive-nova:ui-locale:v1','pt-BR')),theme);if(cloud)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
    const p=await ctx.newPage();await p.goto(fixture.origin+(cloud?'/write/'+did:'/write'));await p.getByRole('textbox',{name:'Texto do capítulo'}).waitFor()
    const more=p.locator('.writer-toolbar-more'),toggle=p.locator('.writer-more-tools-button'),last=p.getByRole('button',{name:/Tachado/}),color=p.getByRole('button',{name:'Cor do texto',exact:true})
    await last.focus();await p.keyboard.press('Tab')
    if(baseline){console.log({cloud,width,collapsedHeight:await more.evaluate(el=>el.getBoundingClientRect().height),focusInsideHidden:await more.evaluate(el=>el.contains(document.activeElement))});await ctx.close();continue}
    if(width<=900){eq(await more.evaluate(el=>getComputedStyle(el).visibility),'hidden');eq(await toggle.evaluate(el=>el===document.activeElement),true);eq(await toggle.getAttribute('aria-expanded'),'false');eq(await toggle.getAttribute('aria-controls'),await more.getAttribute('id'));await toggle.press('Enter');eq(await toggle.getAttribute('aria-expanded'),'true');eq(await more.evaluate(el=>getComputedStyle(el).visibility),'visible');await p.keyboard.press('Tab');await p.waitForTimeout(180);const nextFocus=await more.evaluate(el=>({inside:el.contains(document.activeElement),active:document.activeElement?.getAttribute('aria-label')||document.activeElement?.tagName,expandedHeight:el.clientHeight,first:Array.from(el.querySelectorAll('button,input,select')).filter(e=>e.tabIndex>=0&&!e.disabled).slice(0,3).map(e=>({name:e.getAttribute('aria-label')||e.tagName,visibility:getComputedStyle(e).visibility,rect:e.getBoundingClientRect().toJSON(),inert:!!e.closest('[inert]')}))}));assert(nextFocus.inside,JSON.stringify(nextFocus));checks++;await color.focus();eq(await color.evaluate(el=>el===document.activeElement&&(getComputedStyle(el).outlineStyle!=='none'||getComputedStyle(el.parentElement).outlineStyle!=='none')),true);await p.keyboard.press('Tab');eq(await more.evaluate(el=>el.contains(document.activeElement)),true);await p.keyboard.press('Shift+Tab');eq(await color.evaluate(el=>el===document.activeElement),true);await p.keyboard.press('Shift+Tab');eq(await toggle.evaluate(el=>el===document.activeElement),true);await color.focus();await p.waitForTimeout(250);eq(await more.evaluate(el=>el.scrollHeight<=el.clientHeight+1||['auto','scroll'].includes(getComputedStyle(el).overflowY)),true)
     if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+`/writer-more-${engine.name}-${width}-${theme}-${cloud?'cloud':'local'}.png`})
     await toggle.focus();await toggle.press('Enter');eq(await more.evaluate(el=>getComputedStyle(el).visibility),'hidden');eq(await toggle.getAttribute('aria-expanded'),'false');await p.keyboard.press('Tab');eq(await more.evaluate(el=>el.contains(document.activeElement)),false)
    }else{eq(await toggle.isVisible(),false);eq(await more.evaluate(el=>getComputedStyle(el).visibility),'visible');eq(await more.evaluate(el=>el.contains(document.activeElement)),true)}
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await ctx.close()
   }
   console.log('Writer collapsed-toolbar focus assertions:',checks,'baseline',baseline);return
  }
  if(process.env.NOVA_QA_MODAL_FOCUS==='1'){
   const baseline=process.env.NOVA_QA_EXPECT_LEGACY==='1',styles=baseline?[[390,'dark']]:[[320,'light'],[390,'dark'],[1366,'light'],[1366,'dark']]
   for(const [width,theme] of styles)for(const cloud of [false,true]){
    html=initial;revision=1;uploads=[];saveCalls=0;mode='allow';let fail=false,releaseResponse
    const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    await ctx.addInitScript(theme=>(localStorage.setItem('archiveNovaTheme',theme),localStorage.setItem('archive-nova:ui-locale:v1','pt-BR')),theme)
    if(cloud)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}])
    await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
    await ctx.route('**/api/import-document',async r=>{await new Promise(ok=>{releaseResponse=ok});await r.fulfill({status:fail?400:200,contentType:'application/json',body:JSON.stringify(fail?{error:'Não foi possível importar esse arquivo. Tente novamente.'}:{name:'Amostra.txt',title:'Amostra fictícia',preview:'Novo texto fictício.',html:'<p>Novo texto fictício.</p>',words:3,characters:19,warnings:[]})})})
    const p=await ctx.newPage();await p.goto(fixture.origin+(cloud?'/write/'+did:'/write'))
    const box=p.getByRole('textbox',{name:'Texto do capítulo'});await box.waitFor();if(!cloud)await box.fill('Texto local fictício preservado QA')
    const before=await box.innerText(),trigger=p.locator('.writer-topbar-actions button').filter({hasText:/^Importar$/}).first(),dialog=p.getByRole('dialog')
    const inside=()=>dialog.evaluate(el=>el.contains(document.activeElement)),restored=()=>trigger.evaluate(el=>document.activeElement===el)
    const open=async()=>{await trigger.focus();const chooser=p.waitForEvent('filechooser');await trigger.press('Enter');await (await chooser).setFiles({name:'qa.txt',mimeType:'text/plain',buffer:Buffer.from('Texto fictício.')});await dialog.waitFor();await p.waitForFunction(()=>document.querySelector('.writer-import-loading'));for(let i=0;i<50&&!releaseResponse;i++)await p.waitForTimeout(20);assert(releaseResponse)}
    await open();if(baseline){console.log({cloud,width,loadingFocusInside:await inside()});releaseResponse();await dialog.getByText('Substituir conteúdo').waitFor();await p.keyboard.press('Tab');console.log({cloud,width,afterTabInside:await inside()});await p.keyboard.press('Escape');console.log({cloud,width,escapeClosed:await dialog.count()===0});await ctx.close();continue}
    eq(await inside(),true);eq(await trigger.evaluate(el=>!!el.closest('[inert]')),true);await p.keyboard.press('Tab');eq(await inside(),true);await p.keyboard.press('Shift+Tab');eq(await inside(),true);await p.keyboard.press('Escape');eq(await dialog.isVisible(),true);releaseResponse();await dialog.getByText('Substituir conteúdo').waitFor();eq(await inside(),true)
    const close=dialog.getByRole('button',{name:'Fechar',exact:true}),apply=dialog.getByRole('button',{name:'Importar para o editor →'});await close.focus();await p.keyboard.press('Shift+Tab');eq(await apply.evaluate(el=>el===document.activeElement),true);await p.keyboard.press('Tab');eq(await close.evaluate(el=>el===document.activeElement),true)
    await p.keyboard.press('Tab');eq(await inside(),true);await p.keyboard.press('ArrowDown');eq(await dialog.getByRole('radio',{name:/Inserir no final/}).isChecked(),true);eq(await inside(),true)
    await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});await p.waitForFunction(el=>document.activeElement===el,await trigger.elementHandle());eq(await restored(),true);eq(await trigger.evaluate(el=>!!el.closest('[inert]')),false);eq(await box.innerText(),before);eq(uploads.length,0)
    fail=true;releaseResponse=null;await open();releaseResponse();await dialog.getByText('Não foi possível importar esse arquivo.',{exact:false}).waitFor();eq(await inside(),true);eq(await apply.isDisabled(),true)
    await close.focus();await p.keyboard.press('Shift+Tab');eq(await dialog.getByRole('button',{name:'Cancelar'}).evaluate(el=>document.activeElement===el),true)
    await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));await p.waitForTimeout(250);eq(await dialog.evaluate(el=>{const h=el.querySelector('h2'),r=h.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),true)
    eq(await auditModal(p,dialog,'import-error-'+theme+'-'+cloud),0)
    if(process.env.NOVA_QA_SCREENSHOTS){const path=require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,`import-modal-${engine.name}-${width}-${theme}-${cloud?'cloud':'local'}.png`);const screenshot=await p.screenshot({path,animations:'disabled'});const box=await dialog.boundingBox(),pix=await require('sharp')(screenshot).extract({left:Math.round(box.x+Math.min(28,box.width/4)),top:Math.round(box.y+12),width:2,height:2}).removeAlpha().raw().toBuffer();eq([...pix].every(v=>v<115),true)}
    await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});await p.waitForFunction(el=>document.activeElement===el,await trigger.elementHandle());eq(await box.innerText(),before);eq(await restored(),true);eq(uploads.length,0)
    // Confirm an intentional append; the pre-existing manuscript must remain.
    fail=false;releaseResponse=null;await open();releaseResponse();await dialog.getByText('Substituir conteúdo').waitFor();await dialog.getByRole('radio',{name:/Inserir no final/}).check();eq(await dialog.getByRole('radio',{name:/Inserir no final/}).isChecked(),true);eq(await inside(),true)
    if(process.env.NOVA_QA_SCREENSHOTS){await p.waitForTimeout(250);await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+`/import-success-${engine.name}-${width}-${theme}-${cloud?'cloud':'local'}.png`,animations:'disabled'})}
    await apply.click();await dialog.waitFor({state:'hidden'});await box.getByText('Novo texto fictício.',{exact:true}).waitFor();eq((await box.innerText()).includes(before),true);eq(uploads.length,0);eq(await trigger.evaluate(el=>!!el.closest('[inert]')),false)
    const select=p.locator('.writer-tool-select').first();eq(await select.evaluate(el=>getComputedStyle(el).appearance==='none'&&getComputedStyle(el).backgroundColor!=='rgba(0, 0, 0, 0)'&&getComputedStyle(el).color!==getComputedStyle(el).backgroundColor),true);await p.waitForTimeout(180);if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+`/writer-toolbar-${engine.name}-${width}-${theme}-${cloud?'cloud':'local'}.png`});await ctx.close()
   }
   console.log('Writer import dialog focus assertions:',checks,'baseline',baseline);return
  }
  if(process.env.NOVA_QA_WRITER_IMAGE_PREFLIGHT==='1'){
   const sharp=require('sharp'),base=sharp({create:{width:96,height:64,channels:3,background:'#9a4264'}})
   const wide=await sharp({create:{width:6001,height:32,channels:3,background:'#9a4264'}}).png().toBuffer()
   const ordinary=[['qa.png','image/png',await base.clone().png().toBuffer()],['qa.jpg','image/jpeg',await base.clone().jpeg({progressive:true}).toBuffer()],['qa.webp','image/webp',await base.clone().webp().toBuffer()]]
   for(const width of [320,390,1366]){
    html=initial;revision=1;uploads=[];saveCalls=0;mode='allow'
    const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}])
    await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
    await ctx.addInitScript(()=>{window.qaDecodeCount=0;const original=window.createImageBitmap;window.createImageBitmap=function(blob,...args){if(blob instanceof File&&blob.name.startsWith('qa.'))window.qaDecodeCount++;return original.call(this,blob,...args)}})
    const p=await ctx.newPage();await p.goto(fixture.origin+'/write/'+did)
    const textbox=p.getByRole('textbox',{name:'Texto do capítulo'});await textbox.waitFor()
    const input=p.locator('.writer-image-insert input[type=file]').first(),error=p.locator('.writer-image-insert-error'),textBefore=await textbox.innerText()
    for(const [name,mimeType,buffer,expected] of [
     ['qa.txt','text/plain',Buffer.from('Amostra fictícia.'),'Escolha JPEG, PNG ou WebP estático de até 10 MB.'],
     ['qa.png','image/png',Buffer.from('Amostra fictícia.'),'Use uma imagem JPEG, PNG ou WebP estática e válida.'],
     ['qa.png','image/png',wide,'Imagem grande demais ou inválida. Use até 6.000 px por lado e 24 megapixels.']]){
      await input.setInputFiles({name,mimeType,buffer});await error.waitFor();eq(await error.innerText(),expected);eq(await p.evaluate(()=>window.qaDecodeCount),0);eq(uploads.length,0);eq(await textbox.innerText(),textBefore);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);eq(await error.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1}),true)
    }
    if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-image-preflight-'+width+'.png'})
    for(const [name,mimeType,buffer] of ordinary){const expected=uploads.length+1;await p.locator('.tiptap p').last().click();await p.keyboard.press('End');await input.setInputFiles({name,mimeType,buffer});await p.waitForFunction(expected=>document.querySelectorAll('.tiptap figure.an-writer-image').length===expected||document.querySelector('.writer-image-insert-error')!==null,expected,{timeout:7000});eq(await error.count(),0);eq(await p.evaluate(()=>window.qaDecodeCount),uploads.length);eq(uploads.at(-1).size<=1024*1024,true)}
    eq(uploads.length,ordinary.length);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await ctx.close()
   }
   console.log('Writer image preflight and successful insert assertions:',checks);return
  }
  for(const width of [390,1366]){
   html=initial;revision=1;uploads=[];saveCalls=0;mode='allow'
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
   await ctx.route('**/hit',r=>r.fulfill({status:204,body:''}))
   const p=await ctx.newPage();await p.goto(fixture.origin+'/write/'+did)
   const textbox=p.getByRole('textbox',{name:'Texto do capítulo'});await textbox.waitFor()
   const launcher=p.getByRole('button',{name:'Workspace',exact:true}),dock=p.locator('#writer-workspace-dock')
   eq(await dock.getAttribute('inert')!==null,true);await launcher.click()
   eq(await launcher.getAttribute('aria-expanded'),'true');eq(await dock.getAttribute('inert'),null)
   await dock.getByRole('button',{name:'Fechar Workspace'}).click();eq(await dock.getAttribute('inert')!==null,true)
   await textbox.click();await p.keyboard.press('Control+Home')
   await p.getByRole('button',{name:'Inserir imagem',exact:true}).waitFor()
   await p.locator('.writer-image-insert input[type=file]').first().setInputFiles({name:'qa.webp',mimeType:'image/webp',buffer:image})
   const figure=p.locator('.tiptap figure.an-writer-image').first();await figure.waitFor()
   eq(uploads.length,1);eq(uploads[0].path.includes('writer-media-private/'+owner+'/'),true);eq(uploads[0].size>0,true)
   await figure.locator('img').click()
   const options=figure.getByRole('group',{name:'Opções da imagem'});await options.waitFor()
   await options.getByLabel('Posição').selectOption('wrap-left')
   await options.getByRole('slider').fill('45')
   await options.getByLabel('Descrição acessível').fill('Ilustração fictícia de montanhas')
   await options.getByLabel('Legenda').fill('Figura 1 — estrada de teste')
   eq(await figure.getAttribute('data-layout'),'wrap-left');eq(await figure.getAttribute('data-width'),'45')
   await p.waitForTimeout(1800);if(process.env.NOVA_QA_SCREENSHOTS){await figure.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-image-controls-'+width+'.png'})}eq(saveCalls>0,true);eq(html.includes('data-layout="wrap-left"'),true);eq(html.includes('data-width="45"'),true);eq(html.includes('Figura 1'),true)
   await p.reload();await p.locator('.tiptap figure.an-writer-image').waitFor()
   eq(await figure.getAttribute('data-width'),'45');eq(await figure.getAttribute('data-layout'),'wrap-left');eq(await figure.locator('img').getAttribute('alt'),'Ilustração fictícia de montanhas')
   await figure.locator('img').click();await options.waitFor()
   const order=()=>figure.evaluate(el=>{const top=el.closest(".tiptap");let child=el;while(child.parentElement!==top)child=child.parentElement;return Array.from(top.children).indexOf(child)})
   const before=await order()
   if(before===0){await options.getByRole('button',{name:'↓ Descer'}).click();eq(await order(),1)}
   else{await options.getByRole('button',{name:'↑ Subir'}).click();eq(await order(),before-1)}
   while(await order()>0){const prev=await order();await options.getByRole('button',{name:'↑ Subir'}).click();eq(await order(),prev-1)}
   await p.waitForTimeout(1500);eq(html.includes('Figura 1'),true);eq(html.indexOf('<figure')<html.indexOf('Uma narrativa'),true)
   const src=await figure.locator('img').getAttribute('src')
   eq(src.startsWith('/api/writer-media/'+owner+'/'),true)
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS){await figure.evaluate(el=>el.scrollIntoView({block:'center'}));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-image-editor-'+width+'.png'})}
   const ok=await fetch(origin+src);eq(ok.status,200);eq(ok.headers.get('content-type'),'image/webp');eq(ok.headers.get('cache-control').includes('no-store'),true)
   mode='deny';eq((await fetch(origin+src)).status,404)
   mode='invalid';eq((await fetch(origin+src)).status,404)
   mode='oversize';eq((await fetch(origin+src)).status,404)
   mode='allow';await p.goto(fixture.origin+'/works/'+wid)
   const rendered=p.locator('.public-chapter-paper figure.an-writer-image');await rendered.waitFor()
   eq(await rendered.getAttribute('data-layout'),'wrap-left');eq(await rendered.getAttribute('data-width'),'45');eq(await rendered.locator('img').getAttribute('alt'),'Ilustração fictícia de montanhas')
   await rendered.locator('img').scrollIntoViewIfNeeded();await p.waitForFunction(()=>document.querySelector('.public-chapter-paper figure img')?.naturalWidth>0)
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS){await rendered.evaluate(el=>el.scrollIntoView({block:'center'}));await rendered.locator('img').evaluate(img=>img.decode());await p.waitForTimeout(450);await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-image-reader-'+width+'.png'})}
   await ctx.close()
  }
  console.log('Writer image editor/reader/storage mock assertions:',checks)
 }finally{await browser?.close();await fixture?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
