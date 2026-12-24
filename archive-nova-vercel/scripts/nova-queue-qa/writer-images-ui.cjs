const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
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
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [390,1366]){
   html=initial;revision=1;uploads=[];saveCalls=0;mode='allow'
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   await ctx.route('**/hit',r=>r.fulfill({status:204,body:''}))
   const p=await ctx.newPage();await p.goto(origin+'/write/'+did)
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
   mode='allow';await p.goto(origin+'/works/'+wid)
   const rendered=p.locator('.public-chapter-paper figure.an-writer-image');await rendered.waitFor()
   eq(await rendered.getAttribute('data-layout'),'wrap-left');eq(await rendered.getAttribute('data-width'),'45');eq(await rendered.locator('img').getAttribute('alt'),'Ilustração fictícia de montanhas')
   await rendered.locator('img').scrollIntoViewIfNeeded();await p.waitForFunction(()=>document.querySelector('.public-chapter-paper figure img')?.naturalWidth>0)
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS){await rendered.evaluate(el=>el.scrollIntoView({block:'center'}));await rendered.locator('img').evaluate(img=>img.decode());await p.waitForTimeout(450);await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-image-reader-'+width+'.png'})}
   await ctx.close()
  }
  console.log('Writer image editor/reader/storage mock assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
