const {auditModal}=require('./modal-accessibility.cjs')
const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),{mkdirSync}=require('node:fs'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',did='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',c1='cccccccc-cccc-4ccc-accc-cccccccccccc',c2='dddddddd-dddd-4ddd-addd-dddddddddddd',c3='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee'
const user={id:owner,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let revision,chapters,reorderCalls,saveCalls,metaCalls,checks=0
const initial=()=>[
 {id:c1,title:'O começo',synopsis:'A protagonista encontra o mapa perdido. Ela precisa escolher um caminho.',pov:'Lia',stage:'DRAFT',target_words:500,word_count:100,content_html:'<h1>A chegada</h1><p>Texto do começo.</p><h2>Uma escolha</h2><p>Decisão.</p>',position:1},
 {id:c2,title:'A travessia',synopsis:'Uma floresta dividida obriga a equipe a descobrir outra rota.',pov:'Nuno',stage:'REVISION',target_words:600,word_count:400,content_html:'<h1>O rio</h1><p>Texto da travessia.</p><h3>A ponte</h3>',position:2},
 {id:c3,title:'Além do vale',synopsis:'A chegada ao destino revela uma nova história.',pov:'Lia',stage:'IDEA',target_words:1000,word_count:0,content_html:'<p>Texto do vale.</p>',position:3}
].map(ch=>({...ch,content_json:{},revision:1,updated_at:new Date(0).toISOString()}))
const reset=()=>{revision=1;chapters=initial();reorderCalls=[];saveCalls=[];metaCalls=[]};reset()
const eq=(a,b)=>{assert.equal(a,b);checks++}
const setOrder=ids=>{chapters=ids.map((id,i)=>({...chapters.find(ch=>ch.id===id),position:i+1}));revision++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p.endsWith('/get_writer_draft')){res.end(JSON.stringify({id:did,title:'Crônicas do Vale QA',revision,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),chapters}));return}
 if(p.endsWith('/writer_workspace_state')){res.end(JSON.stringify({assets:[],annotations:[],versions:process.env.NOVA_QA_WORKSPACE_DIALOGS==='1'?[{id:'ffffffff-ffff-4fff-afff-ffffffffffff',chapter_id:c1,source:'MANUAL',revision:1,word_count:4,created_at:new Date(0).toISOString(),content_html:'<p>Versão de teste anterior.</p>'}]:[],activity:[],beta_invites:[],beta_feedback:[]}));return}
 let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{}
 if(p.endsWith('/reorder_writer_draft_chapters')){reorderCalls.push(body.ordered_chapter_ids);setOrder(body.ordered_chapter_ids);res.end('null');return}
 if(p.endsWith('/writer_update_chapter_meta')){metaCalls.push(body);const ch=chapters.find(ch=>ch.id===body.target_chapter);Object.assign(ch,{stage:body.next_stage,synopsis:body.next_synopsis,pov:body.next_pov,target_words:body.next_target_words});revision++;res.end('null');return}
 if(p.endsWith('/save_writer_draft')){saveCalls.push(body);const ch=chapters.find(ch=>ch.id===body.target_chapter);if(body.expected_draft_revision!==revision||body.expected_chapter_revision!==ch.revision){res.end(JSON.stringify({conflict:true,draft_revision:revision,chapter_revision:ch.revision,remote:{title:'Crônicas do Vale QA',chapter_title:ch.title,content_html:ch.content_html,word_count:ch.word_count}}));return}ch.content_html=body.next_content_html;ch.revision++;revision++;res.end(JSON.stringify({ok:true,conflict:false,draft_revision:revision,chapter_revision:ch.revision,updated_at:new Date().toISOString()}));return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser,fixture
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3109);browser=await engine.launch()
  if(process.env.NOVA_QA_WRITER_REFLOW==='1'){
   const baseline=process.env.NOVA_QA_EXPECT_LEGACY==='1', failures=[]
   const frames=[[320,640],[390,844],[768,1024],[1366,768]]
   const word='Constelacao'+ 'extraordinaria'.repeat(10),link='Referencia'+ 'bibliografica'.repeat(10),code='linha  '+ 'dados'.repeat(75)+'\n  fim'
   const fit=(el)=>{const range=document.createRange();range.selectNodeContents(el);const r=el.closest('.story-editor-content,.writer-xp-preview-text').getBoundingClientRect();return [...range.getClientRects()].every(x=>x.left>=r.left-2&&x.right<=r.right+2)}
   const check=(actual,expected,label)=>{checks++;if(actual!==expected)failures.push({label,actual,expected})}
   for(const [width,height] of frames)for(const theme of ['light','dark']){
    reset();chapters[0].content_html='<h1>Manuscrito QA</h1><p>'+word+'</p><p><a href="https://example.invalid/reference">'+link+'</a></p><pre><code>'+code+'</code></pre><p>Fim intacto.</p>'
    const ctx=await browser.newContext({...fixture.context,viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce'})
    await ctx.addInitScript(t=>{localStorage.setItem('archiveNovaTheme',t);localStorage.setItem('archive-nova:ui-locale:v1','pt-BR')},theme);await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
    const p=await ctx.newPage(),tag=engine.name+'-'+width+'-'+theme
    await p.goto(fixture.origin+'/write/'+did);const textbox=p.getByRole('textbox',{name:'Texto do capítulo'});await textbox.waitFor();await textbox.locator('p').filter({hasText:word}).waitFor()
    const before=await textbox.innerText()
    // Select the manuscript's first paragraph, then format using the actual toolbar.
    const paragraph=textbox.locator('p').filter({hasText:word})
    await paragraph.click();await paragraph.evaluate(el=>{el.closest('[contenteditable]').focus();const r=document.createRange();r.selectNodeContents(el);const s=window.getSelection();s.removeAllRanges();s.addRange(r)})
    await p.waitForTimeout(300)
    check(await p.evaluate(()=>window.getSelection().toString()),word,tag+' actual selection')
    await p.getByLabel('Tamanho da fonte',{exact:true}).selectOption('48px')
    await p.getByLabel('Fonte',{exact:true}).selectOption({label:'Monoespaçada'})
    await p.waitForTimeout(350)

    const formatted=paragraph.locator('span').first()
    check(await formatted.count(),1,tag+' font mark')
    check(await formatted.evaluate(el=>getComputedStyle(el).fontSize),'48px',tag+' size')
    check(await formatted.evaluate(el=>getComputedStyle(el).fontFamily.includes('Courier New')),true,tag+' family')
    check(await textbox.innerText(),before,tag+' original content')
    check(await paragraph.evaluate(fit),true,tag+' editor word fit')
    check(await textbox.locator('a').evaluate(fit),true,tag+' editor link fit')
    check(await textbox.locator('pre').evaluate(el=>el.getBoundingClientRect().width<=el.parentElement.clientWidth+2),true,tag+' code container')
    check(await textbox.locator('pre').textContent(),code,tag+' code content')
    check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,tag+' editor document width')
    if(process.env.NOVA_QA_SCREENSHOTS){await paragraph.evaluate(el=>el.scrollIntoView({block:'center'}));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-'+tag+'.png'})}
    // Wait for the mock save through the Writer's regular autosave.
    for(let i=0;i<30&&!chapters[0].content_html.includes('48px');i++)await p.waitForTimeout(150)
    check(chapters[0].content_html.includes('48px'),true,tag+' saved mark')
    // Reopen the draft to ensure the formatted manuscript survives persistence.
    await p.reload();await textbox.waitFor();await paragraph.locator('span').first().waitFor()
    check(await paragraph.locator('span').first().evaluate(el=>getComputedStyle(el).fontSize),'48px',tag+' reopened font size')
    check(await textbox.innerText(),before,tag+' reopened text')
    const launcher=p.getByRole('button',{name:'Workspace',exact:true}),dock=p.locator('#writer-workspace-dock')
    await launcher.click();await dock.getByRole('button',{name:'Capítulos',exact:true}).click();await dock.getByRole('button',{name:'Lista',exact:true}).click()
    const trigger=dock.getByRole('button',{name:'Prévia',exact:true}).first()
    await trigger.click();const dialog=p.locator('.writer-xp-preview'),preview=dialog.locator('.writer-xp-preview-text')
    await dialog.waitFor();await preview.locator('p').filter({hasText:word}).waitFor()
    check(await preview.locator('p').filter({hasText:word}).evaluate(fit),true,tag+' preview word fit')
    check(await preview.locator('a').evaluate(fit),true,tag+' preview link fit')
    check(await preview.locator('pre').textContent(),code,tag+' preview code content')
    check(await preview.locator('pre code').evaluate(fit),true,tag+' preview code text fit')
    check(await preview.locator('pre').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,tag+' preview code width')
    check(await preview.locator('a').evaluate(el=>{const c=getComputedStyle(el);const probe=document.createElement('span');probe.style.color='var(--accent)';el.parentElement.append(probe);const expected=getComputedStyle(probe).color;probe.remove();return c.textDecorationLine.includes('underline')&&c.color===expected}),true,tag+' preview link style')
    check(await dialog.locator('article').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,tag+' preview fit')
    check(await preview.locator('p span').first().evaluate(el=>getComputedStyle(el).fontSize),'48px',tag+' preview font size')
    if(process.env.NOVA_QA_SCREENSHOTS){await preview.locator('p').filter({hasText:word}).evaluate(el=>el.scrollIntoView({block:'center'}));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/preview-'+tag+'.png'});await preview.locator('pre').evaluate(el=>el.scrollIntoView({block:'center'}));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/preview-code-'+tag+'.png'})}
    const count=saveCalls.length;await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});check(await textbox.innerText(),before,tag+' after preview');check(saveCalls.length,count,tag+' preview no writes')
    await ctx.close()
   }
   console.log(JSON.stringify({engine:engine.name,checks,failures},null,2))
   if(!baseline)assert.equal(failures.length,0)
   return
  }
  if(process.env.NOVA_QA_WORKSPACE_DIALOGS==='1'){
   const baseline=process.env.NOVA_QA_EXPECT_LEGACY==='1'
   for(const [width,theme] of baseline?[[390,'dark']]:[[320,'light'],[390,'dark'],[1366,'light'],[1366,'dark']]){
    reset();const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    await ctx.addInitScript(t=>{localStorage.setItem('archiveNovaTheme',t);localStorage.setItem('archive-nova:ui-locale:v1','pt-BR')},theme);await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
    const p=await ctx.newPage();await p.goto(fixture.origin+'/write/'+did);const textbox=p.getByRole('textbox',{name:'Texto do capítulo'});await textbox.waitFor();const before=await textbox.innerText()
    const launcher=p.getByRole('button',{name:'Workspace',exact:true}),dock=p.locator('#writer-workspace-dock');await launcher.click();await dock.getByRole('button',{name:'Capítulos',exact:true}).click();await dock.getByRole('button',{name:'Lista',exact:true}).click()
    for(const kind of ['preview','compare']){
     if(kind==='compare')await dock.getByRole('button',{name:'Versões',exact:true}).click()
     const trigger=dock.getByRole('button',{name:kind==='preview'?'Prévia':'Comparar',exact:true}).first(),dialog=p.locator('.writer-xp-preview');await trigger.focus();await trigger.press('Enter');await dialog.waitFor()
     if(baseline){console.log({kind,width,focusInside:await dialog.evaluate(el=>el.contains(document.activeElement)),accessibleLabel:await dialog.getAttribute('aria-labelledby')});await p.keyboard.press('Escape');console.log({kind,escapeClosed:await dialog.count()===0});if(await dialog.count())await dialog.locator('header button').click();continue}
     eq(await dialog.evaluate(el=>el.contains(document.activeElement)),true);eq(await dialog.getAttribute('aria-modal'),'true');eq(await dialog.getAttribute('aria-labelledby'),kind==='preview'?'workspace-preview-title':'workspace-diff-title');eq(await trigger.evaluate(el=>!!el.closest('[inert]')),true)
     const closer=dialog.getByRole('button',{name:kind==='preview'?'Fechar prévia':'Fechar comparação'}),scrollRegion=dialog.locator('article').first();await p.keyboard.press('Tab');eq(await scrollRegion.evaluate(el=>document.activeElement===el),true);await p.keyboard.press('Tab');eq(await closer.evaluate(el=>document.activeElement===el),true);await p.keyboard.press('Tab');eq(await scrollRegion.evaluate(el=>document.activeElement===el),true);await p.keyboard.press('Shift+Tab');eq(await closer.evaluate(el=>document.activeElement===el),true)
     eq(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);eq(await scrollRegion.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
     await p.waitForTimeout(180);eq(await dialog.evaluate(el=>{const h=el.querySelector('h2'),r=h.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),true)
     eq(await auditModal(p,dialog,'workspace-'+kind+'-'+theme),0)
     if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+`/workspace-${kind}-${engine.name}-${width}-${theme}.png`})
     await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});await p.waitForFunction(el=>el===document.activeElement,await trigger.elementHandle());eq(await trigger.evaluate(el=>!!el.closest('[inert]')),false);eq(await textbox.innerText(),before);eq(saveCalls.length,0);eq(metaCalls.length,0)
    }
    await ctx.close()
   }
   console.log('Workspace preview/comparison keyboard assertions:',checks,'baseline',baseline);return
  }
  for(const [width,theme] of [[320,'light'],[390,'light'],[1366,'light'],[390,'dark'],[1366,'dark']]){
   reset()
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addInitScript(t=>{localStorage.setItem('archiveNovaTheme',t);localStorage.setItem('archive-nova:ui-locale:v1','pt-BR')},theme)
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
   const p=await ctx.newPage();await p.goto(fixture.origin+'/write/'+did);const textbox=p.getByRole('textbox',{name:'Texto do capítulo'});await textbox.waitFor()
   const launcher=p.getByRole('button',{name:'Workspace',exact:true}),dock=p.locator('#writer-workspace-dock')
   await launcher.click();await dock.getByRole('button',{name:'Capítulos',exact:true}).click()
   const board=dock.getByLabel('Quadro de capítulos'),cards=board.locator('article')
   await cards.first().waitFor();eq(await p.locator('html').getAttribute('data-theme'),theme);eq(await cards.count(),3);eq(await board.getByRole('progressbar',{name:'Meta de O começo'}).getAttribute('aria-valuenow'),'20')
   eq(await board.getByRole('button',{name:'Subir O começo'}).isDisabled(),true)
   eq(await board.getByRole('button',{name:'Descer Além do vale'}).isDisabled(),true)
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/chapter-board-'+width+(theme==='dark'?'-dark':'')+'.png'})}
   await board.getByRole('button',{name:'Descer O começo'}).click();await p.waitForFunction(()=>document.querySelector('.writer-chapter-card')?.getAttribute('data-chapter-id')==='dddddddd-dddd-4ddd-addd-dddddddddddd')
   eq(reorderCalls.length,1);eq(reorderCalls[0].join(','),[c2,c1,c3].join(','));eq(saveCalls.length,0);eq((await textbox.innerText()).includes('Texto do começo.'),true)
   // Metadata edits remain in the selected chapter, not in the manuscript.
   await board.getByRole('button',{name:'Editar A travessia'}).click()
   await dock.getByLabel('Sinopse privada').fill('Sinopse atualizada na bancada QA')
   await dock.getByLabel('Etapa').selectOption('READY')
   await dock.getByRole('button',{name:'Salvar capítulo'}).click()
   await dock.getByText('Capítulo organizado.',{exact:true}).waitFor()
   eq(metaCalls.length,1);eq(metaCalls[0].next_stage,'READY');eq(metaCalls[0].target_chapter,c2)
   await dock.getByRole('button',{name:'Quadro',exact:true}).click()
   eq(await cards.first().getAttribute('data-stage'),'READY');eq((await cards.first().innerText()).includes('Sinopse atualizada'),true)
   // Outline reads internal headings and opens the selected chapter.
   await dock.getByRole('button',{name:'Sumário',exact:true}).click()
   const outline=dock.getByLabel('Sumário por títulos');await outline.waitFor()
   eq(await outline.getByText('A chegada',{exact:true}).isVisible(),true);eq(await outline.getByText('A ponte',{exact:true}).isVisible(),true)
   if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/chapter-outline-'+width+(theme==='dark'?'-dark':'')+'.png'})
   await outline.getByRole('button',{name:/A travessia/}).click();await p.waitForFunction(()=>document.querySelector('#writer-workspace-dock')?.hasAttribute('inert'))
   eq((await textbox.innerText()).includes('Texto da travessia.'),true);eq(await p.getByRole('textbox',{name:'Título do capítulo'}).inputValue(),'A travessia')
   await textbox.click();await p.keyboard.press('Control+End');await p.keyboard.insertText(' Editado depois do quadro.')
   await p.waitForTimeout(1900);eq(saveCalls.length,1);eq(saveCalls[0].expected_draft_revision,3);eq(saveCalls[0].target_chapter,c2);eq(chapters.find(ch=>ch.id===c2).content_html.includes('Editado depois do quadro.'),true)
   if(width===1366&&theme==='light'){
    await launcher.click();await dock.getByRole('button',{name:'Quadro',exact:true}).click();await cards.first().waitFor()
    // A concurrent reordering is detected before writing stale order.
    setOrder([c3,c2,c1])
    await board.getByRole('button',{name:'Descer A travessia'}).click()
    await dock.getByText(/A ordem mudou em outro dispositivo/).waitFor();eq(reorderCalls.length,1)
    eq(await cards.first().getAttribute('data-chapter-id'),c3)
    // Desktop drag and drop uses the same guarded reorder path.
    await cards.first().dragTo(cards.last());await dock.getByText('Ordem dos capítulos atualizada.').waitFor()
    eq(reorderCalls.length,2);eq(reorderCalls[1].join(','),[c2,c1,c3].join(','))
   }
   await ctx.close()
  }
  console.log('Writer chapter board/outline assertions:',checks)
 }finally{await browser?.close();await fixture?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
