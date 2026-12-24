const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),{mkdirSync}=require('node:fs'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',did='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',c1='cccccccc-cccc-4ccc-accc-cccccccccccc',c2='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id:owner,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let revision,chapters,saveCalls,checks=0
const reset=()=>{revision=1;saveCalls=[];chapters=[
 {id:c1,title:'Primeiro capítulo',content_html:'<p>Texto original QA.</p><h2>Eco</h2><p>Primeira seção.</p><h2>Eco</h2><p>Segunda seção.</p>',position:1,word_count:8},
 {id:c2,title:'Segundo capítulo',content_html:'<h1>Chegada</h1><p>Texto da chegada intacto.</p><h3>A ponte</h3><p>Texto final intacto.</p>',position:2,word_count:8}
].map(ch=>({...ch,content_json:{},revision:1,updated_at:new Date(0).toISOString()}))};reset()
const eq=(a,b)=>{assert.equal(a,b);checks++}
const snippet={id:'eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',kind:'SNIPPET',title:'Frase guardada',body:'<b>Trecho literal</b>\n\nOutra linha.',metadata:{},created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString()}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){if(!req.headers.authorization||req.headers.authorization==='Bearer sb_publishable_localtest'){res.statusCode=401;res.end('{}')}else res.end(JSON.stringify(user));return}
 if(p.endsWith('/get_writer_draft')){res.end(JSON.stringify({id:did,title:'QA modelos',revision,chapters,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString()}));return}
 if(p.endsWith('/writer_workspace_state')){res.end(JSON.stringify({assets:[snippet],annotations:[],versions:[],activity:[],beta_invites:[],beta_feedback:[]}));return}
 let raw='';for await(const c of req)raw+=c;const body=raw?JSON.parse(raw):{}
 if(p.endsWith('/save_writer_draft')){saveCalls.push(body);const ch=chapters.find(x=>x.id===body.target_chapter);if(body.expected_draft_revision!==revision||body.expected_chapter_revision!==ch.revision){res.end(JSON.stringify({conflict:true,draft_revision:revision,chapter_revision:ch.revision,remote:{title:'QA modelos',chapter_title:ch.title,content_html:ch.content_html,word_count:ch.word_count}}));return}ch.content_html=body.next_content_html;ch.revision++;revision++;res.end(JSON.stringify({ok:true,conflict:false,draft_revision:revision,chapter_revision:ch.revision,updated_at:new Date().toISOString()}));return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const [width,theme] of [[320,'light'],[390,'dark'],[1366,'light']]){
   reset()
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addInitScript(t=>localStorage.setItem('archiveNovaTheme',t),theme)
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const p=await ctx.newPage();await p.goto(origin+'/write/'+did);const textbox=p.getByRole('textbox',{name:'Texto do capítulo'});await textbox.waitFor()
   const dock=p.locator('#writer-workspace-dock'),launcher=p.getByRole('button',{name:'Workspace',exact:true})
   await launcher.click();await dock.getByRole('button',{name:'Capítulos',exact:true}).click();await dock.getByRole('button',{name:'Sumário',exact:true}).click()
   const outline=dock.getByLabel('Sumário por títulos');await outline.waitFor()
   eq(await outline.getByRole('button',{name:'Ir para Eco (2)',exact:true}).count(),1)
   await outline.getByRole('button',{name:'Ir para Eco (2)',exact:true}).click()
   await p.waitForFunction(()=>document.querySelector('.tiptap h2:nth-of-type(2)')?.classList.contains('writer-heading-target'))
   eq(await textbox.locator('h2').nth(1).getAttribute('class'),'writer-heading-target');eq(await textbox.locator('h2').nth(0).getAttribute('class'),null)
   eq(await p.locator('html').getAttribute('data-theme'),theme);eq(saveCalls.length,0)
   if(width<=390){for(const label of ['Salvar','Buscar'])eq(await p.locator('.writer-mobile-dock').getByRole('button',{name:new RegExp(label)}).evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),true)}
   await launcher.click();await outline.getByRole('button',{name:'Ir para A ponte (1)',exact:true}).click();await p.locator('.tiptap h3.writer-heading-target').waitFor()
   eq(await p.getByRole('textbox',{name:'Título do capítulo'}).inputValue(),'Segundo capítulo');eq(saveCalls.length,0)
   if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-heading-'+width+'.png'})}
   const trigger=p.getByRole('button',{name:'Modelos de escrita',exact:true});await textbox.click();await p.keyboard.press('Control+Home')
   // Selection deliberately exists: insertion must not replace it.
   await p.keyboard.press('Shift+End')
   const before=await textbox.innerText()
   await trigger.click();const dialog=p.getByRole('dialog',{name:'Modelos de escrita'});await dialog.waitFor()
   eq(await dialog.getByRole('group',{name:'Tipos de modelo'}).getByRole('button').count(),6);eq(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-models-'+width+'.png'})
   await dialog.getByRole('button',{name:/Cena narrativa/}).click();await dialog.getByRole('button',{name:'Inserir modelo'}).click();await textbox.getByText('Título da cena',{exact:true}).waitFor()
   eq((await textbox.innerText()).includes('Texto da chegada intacto.'),true);eq((await textbox.innerText()).includes('Texto final intacto.'),true);eq((await textbox.innerText()).includes('Chegada'),true)
   eq(before.includes('Texto final intacto.'),true)
   await p.waitForTimeout(1200);eq(chapters[1].content_html.includes('Título da cena'),true)
   if(process.env.NOVA_QA_SCREENSHOTS){await textbox.getByText('Título da cena',{exact:true}).evaluate(el=>el.scrollIntoView({block:'center'}));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-model-inserted-'+width+'.png'})}
   await launcher.click();await dock.getByRole('button',{name:'Planejar',exact:true}).click();await dock.getByRole('button',{name:'Snippet',exact:true}).click()
   await dock.getByRole('button',{name:'Inserir trecho Frase guardada'}).click()
   await textbox.getByText('<b>Trecho literal</b>',{exact:true}).waitFor()
   eq(await textbox.locator('b').count(),0);eq((await textbox.innerText()).includes('Outra linha.'),true)
   await p.waitForTimeout(1200);eq(chapters[1].content_html.includes('&lt;b&gt;Trecho literal&lt;/b&gt;'),true)
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   await ctx.close()
  }
  // Local guest Writer shares the same editor; verify every preset and cancel.
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'})
  await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
  const p=await ctx.newPage();await p.goto(origin+'/write');const text=p.getByRole('textbox',{name:'Texto do capítulo'});await text.waitFor()
  await text.click();await p.keyboard.insertText('Meu rascunho local.')
  const trigger=p.getByRole('button',{name:'Modelos de escrita',exact:true}),dialog=p.getByRole('dialog',{name:'Modelos de escrita'})
  await trigger.click();await dialog.getByRole('button',{name:'Cancelar'}).click();eq(await text.innerText(),'Meu rascunho local.')
  for(const [name,expected] of [['Abertura de capítulo','Título do capítulo'],['Cena narrativa','Título da cena'],['Diálogo','[Fala do personagem]'],['Carta ou diário','[Data e local]'],['Roteiro de cena','CENA — [Local / momento]'],['Transição de cena','[Nova cena]']]){
   await trigger.click();await dialog.getByRole('button',{name:new RegExp(name)}).click();await dialog.getByRole('button',{name:'Inserir modelo'}).click()
   await text.getByText(expected,{exact:false}).first().waitFor();eq((await text.innerText()).includes(expected),true);eq((await text.innerText()).includes('Meu rascunho local.'),true)
  }
  eq(await text.locator('hr').count(),1);await ctx.close()
  console.log('Writer heading navigation and templates assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
