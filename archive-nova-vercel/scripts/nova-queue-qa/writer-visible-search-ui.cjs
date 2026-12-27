const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',did='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',c1='cccccccc-cccc-4ccc-accc-cccccccccccc',c2='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id:owner,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let chapters,revision,searchCalls,replaceCalls,saveCalls,checks=0
const reset=()=>{revision=1;searchCalls=[];replaceCalls=[];saveCalls=[];chapters=[
 {id:c1,title:'Primeiro capítulo',content_html:'<p>QA QA . Texto</p>',position:1,word_count:4},
 {id:c2,title:'Segundo capítulo',content_html:'<p>BuscaGlobal <a href="https://example.invalid/BuscaGlobal">link</a></p>',position:2,word_count:2}
].map(ch=>({...ch,content_json:{},revision:1,updated_at:new Date(0).toISOString()}))};reset()
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p.endsWith('/get_writer_draft')){res.end(JSON.stringify({id:did,title:'QA search',revision,chapters,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString()}));return}
 if(p.endsWith('/writer_workspace_state')){res.end(JSON.stringify({assets:[],annotations:[],versions:[],activity:[],beta_invites:[],beta_feedback:[]}));return}
 let raw='';for await(const c of req)raw+=c;const body=raw?JSON.parse(raw):{}
 if(p.endsWith('/writer_search_draft')){searchCalls.push(body);res.end(JSON.stringify([{chapter_id:c2,title:'Segundo capítulo',position:2,matches:1,skipped:false}]));return}
 if(p.endsWith('/writer_replace_draft')){replaceCalls.push(body);if(body.apply_changes){chapters[1].content_html='<p>TextoNovo <a href="https://example.invalid/BuscaGlobal">link</a></p>';chapters[1].revision++;revision++}res.end(JSON.stringify({chapters:1,replacements:1,skipped:0}));return}
 if(p.endsWith('/save_writer_draft')){saveCalls.push(body);const ch=chapters.find(x=>x.id===body.target_chapter);if(body.expected_draft_revision!==revision||body.expected_chapter_revision!==ch.revision){res.end(JSON.stringify({conflict:true,draft_revision:revision,chapter_revision:ch.revision,remote:{title:'QA search',chapter_title:ch.title,content_html:ch.content_html,word_count:ch.word_count}}));return}ch.content_html=body.next_content_html;ch.revision++;revision++;res.end(JSON.stringify({ok:true,conflict:false,draft_revision:revision,chapter_revision:ch.revision,updated_at:new Date().toISOString()}));return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser,fixture
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3109);browser=await engine.launch()
  if(process.env.NOVA_QA_WORKSPACE_LOCALE==='1'){
   for(const [width,theme] of [[320,'light'],[390,'dark'],[1366,'light'],[1366,'dark']]){
    reset();const ctx=await browser.newContext({...fixture.context,viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
    await ctx.addInitScript(theme=>{localStorage.setItem('archiveNovaTheme',theme);localStorage.setItem('archive-nova:ui-locale:v1','en')},theme)
    await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
    let release
    await ctx.route('**/rpc/writer_search_draft',async r=>{const body=r.request().postDataJSON();if(body.search_text==='Delayed'){await new Promise(ok=>{release=ok});await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{chapter_id:c1,title:'Old result',position:1,matches:1}])});return}if(body.search_text==='NoMatch'){await r.fulfill({status:200,contentType:'application/json',body:'[]'});return}await engine.routeLocalFixture(r,fixture,db)})
    const p=await ctx.newPage();await p.goto(fixture.origin+'/write/'+did)
    const textbox=p.locator('.tiptap[contenteditable=true]');await textbox.getByText('QA QA . Texto',{exact:true}).waitFor()
    const launcher=p.getByRole('button',{name:'Workspace',exact:true}),dock=p.locator('#writer-workspace-dock');await launcher.click()
    await dock.getByRole('button',{name:'Chapters',exact:true}).click()
    const board=dock.getByLabel('Chapter board');await board.waitFor()
    eq(await board.locator('article').count(),2);eq(await board.getByRole('button',{name:'Move up Primeiro capítulo'}).isDisabled(),true);eq(await board.getByRole('button',{name:'Move down Segundo capítulo'}).isDisabled(),true)
    eq(await board.getByText('Draft',{exact:true}).count(),2);eq(await board.getByText('Primeiro capítulo',{exact:true}).count(),1)
    if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/workspace-board-en-'+width+'-'+theme+'.png'})
    await board.getByRole('button',{name:'Edit Primeiro capítulo'}).click();const synopsis=dock.getByRole('textbox',{name:'Private synopsis'});await synopsis.fill('Fictional private draft QA')
    await p.evaluate(()=>{localStorage.setItem('archive-nova:ui-locale:v1','pt-BR');window.dispatchEvent(new Event('archive-nova:ui-locale-change'))})
    await dock.getByRole('button',{name:'Capítulos',exact:true}).waitFor();eq(await dock.getByLabel('Sinopse privada').inputValue(),'Fictional private draft QA')
    await dock.getByRole('button',{name:'Ferramentas',exact:true}).click();const input=dock.getByLabel('Encontrar'),replace=dock.getByLabel('Substituir por')
    await input.fill('Delayed');await dock.getByRole('button',{name:'Buscar',exact:true}).click();for(let i=0;i<100&&!release;i++)await p.waitForTimeout(20);assert(release)
    eq(await dock.getByRole('button',{name:'Buscar',exact:true}).isDisabled(),true);await input.fill('NoMatch');release()
    await p.waitForFunction(()=>!Array.from(document.querySelectorAll('#writer-workspace-dock button')).find(x=>x.innerText==='Buscar')?.disabled)
    eq(await dock.getByText('Old result',{exact:false}).count(),0);await dock.getByRole('button',{name:'Buscar',exact:true}).click();await dock.getByText('Nenhum capítulo encontrado.',{exact:true}).waitFor();eq(replaceCalls.length,0)
    await input.fill('BuscaGlobal');await replace.fill('TextoNovo');await dock.getByRole('button',{name:'Buscar',exact:true}).click();await dock.getByRole('button',{name:/Segundo capítulo.*1 ocorrência/}).waitFor()
    await p.evaluate(()=>{localStorage.setItem('archive-nova:ui-locale:v1','en');window.dispatchEvent(new Event('archive-nova:ui-locale-change'))})
    await dock.getByRole('button',{name:'Tools',exact:true}).waitFor();eq(await dock.getByLabel('Find').inputValue(),'BuscaGlobal');eq(await dock.getByLabel('Replace with').inputValue(),'TextoNovo');eq(await dock.getByRole('button',{name:/Segundo capítulo.*1 match/}).count(),1)
    await dock.getByRole('button',{name:'Preview changes',exact:true}).click();await dock.getByText(/1 match in 1 chapter.*Preview/).waitFor();eq(replaceCalls.length,1);eq(replaceCalls[0].apply_changes,false);eq(chapters[1].content_html.includes('BuscaGlobal'),true)
    if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/workspace-tools-en-'+width+'-'+theme+'.png'})
    p.once('dialog',async d=>{eq(d.message().includes('A version will be saved'),true);await d.dismiss()});await dock.getByRole('button',{name:'Replace',exact:true}).click();await p.waitForTimeout(150);eq(replaceCalls.length,1);eq(chapters[1].content_html.includes('BuscaGlobal'),true)
    eq(await dock.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
    await p.evaluate(require('axe-core').source);const audit=await p.evaluate(async()=>{const a=await window.axe.run(document.querySelector('#writer-workspace-dock'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),incomplete:a.incomplete.length}});console.log({width,theme,audit:JSON.stringify(audit)});eq(audit.violations.length,0)
    await ctx.close()
   }
   console.log('Workspace bilingual board, draft and search checks:',checks);return
  }
  for(const width of [320,390,1366]){
   reset()
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'));await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:fixture.origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx)
   const p=await ctx.newPage();await p.goto(fixture.origin+'/write/'+did);const textbox=p.getByRole('textbox',{name:'Texto do capítulo'});await textbox.waitFor()
   await p.keyboard.press('Control+f')
   const find=p.locator('.writer-find-panel'),input=find.getByRole('textbox',{name:'Localizar'}),replace=find.getByRole('textbox',{name:'Substituir por'})
   await input.waitFor();await input.fill('.');eq(await find.locator('.writer-find-row>span').textContent(),'0/1')
   await input.fill('qa');eq(await find.locator('.writer-find-row>span').textContent(),'0/2');eq(await find.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-local-search-'+width+'.png'})}
   await input.press('Enter');await p.waitForFunction(()=>getSelection().toString()==='QA');eq(await p.evaluate(()=>getSelection().toString()),'QA')
   await replace.fill('ZZ');await find.getByRole('button',{name:'Substituir',exact:true}).click()
   eq((await textbox.innerText()).includes('ZZ QA'),true);eq(await find.locator('.writer-find-row>span').textContent(),'1/1')
   // Same-length replacement must refresh matches; replacement markup is literal.
   await replace.fill('<strong>literal</strong>');await find.getByRole('button',{name:'Substituir',exact:true}).click()
   eq((await textbox.innerText()).includes('<strong>literal</strong>'),true);eq(await textbox.locator('strong').count(),0)
   eq(await find.locator('.writer-find-row>span').textContent(),'0/0')
   await find.getByRole('button',{name:'Fechar busca'}).click();await p.waitForTimeout(1200);eq(saveCalls.length>=1,true)
   const launcher=p.getByRole('button',{name:'Workspace',exact:true}),dock=p.locator('#writer-workspace-dock')
   await launcher.click();await dock.getByRole('button',{name:'Ferramentas',exact:true}).click()
   const globalInput=dock.getByLabel('Encontrar');await globalInput.fill('BuscaGlobal')
   await dock.getByRole('button',{name:'Buscar',exact:true}).click();const result=dock.getByRole('button',{name:/Segundo capítulo.*1 ocorrência/});await result.waitFor()
   eq(searchCalls.length,1);eq(searchCalls[0].search_text,'BuscaGlobal')
   if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-global-search-'+width+'.png'})
   await result.click();await p.waitForFunction(()=>document.querySelector('#writer-workspace-dock')?.hasAttribute('inert'))
   eq(await p.getByRole('textbox',{name:'Título do capítulo'}).inputValue(),'Segundo capítulo')
   await launcher.click();await dock.getByRole('button',{name:'Ferramentas',exact:true}).click();await globalInput.fill('BuscaGlobal');await dock.getByLabel('Substituir por').fill('TextoNovo')
   await dock.getByRole('button',{name:'Pré-calcular'}).click();await dock.getByText(/1 ocorrência\(s\) em 1 capítulo\(s\).*Prévia/).waitFor()
   eq(replaceCalls[0].apply_changes,false);eq(chapters[1].content_html.includes('BuscaGlobal'),true)
   p.once('dialog',d=>d.accept());await dock.getByRole('button',{name:'Substituir',exact:true}).click()
   await dock.getByText(/Substituição aplicada/).waitFor();eq(replaceCalls[1].apply_changes,true)
   eq(chapters[1].content_html.includes('href="https://example.invalid/BuscaGlobal"'),true)
   // Active manuscript isn't replaced behind a user's back; reload is explicit.
   eq((await textbox.innerText()).includes('BuscaGlobal'),true)
   await dock.getByRole('button',{name:'Fechar Workspace'}).click()
   await p.getByRole('button',{name:'Recarregar versão'}).click();await textbox.getByText('TextoNovo',{exact:false}).waitFor()
   eq((await textbox.innerText()).includes('TextoNovo'),true)
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   await ctx.close()
  }
  console.log('Writer visible search UI assertions:',checks)
 }finally{await browser?.close();await fixture?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
