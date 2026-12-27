const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',did='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',c1='cccccccc-cccc-4ccc-accc-cccccccccccc',c2='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id:owner,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let revision=1,calls=[],checks=0,hold=false,release=null
let chapters=[{id:c1,title:'Primeiro capítulo QA',content_html:'<p>Texto inicial.</p>',content_json:{},word_count:2,position:1,revision:1,updated_at:new Date(0).toISOString()},{id:c2,title:'Segundo capítulo QA',content_html:'<p>Outro capítulo.</p>',content_json:{},word_count:2,position:2,revision:1,updated_at:new Date(0).toISOString()}]
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p.endsWith('/get_writer_draft')){res.end(JSON.stringify({id:did,title:'Obra QA',revision,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),chapters}));return}
 if(p.endsWith('/writer_workspace_state')){res.end(JSON.stringify({assets:[],annotations:[],versions:[],activity:[],beta_invites:[],beta_feedback:[]}));return}
 if(p.endsWith('/save_writer_draft')){
  let raw='';for await(const c of req)raw+=c;const data=JSON.parse(raw);calls.push(data)
  if(hold){hold=false;await new Promise(ok=>{release=ok});release=null}
  const chapter=chapters.find(c=>c.id===data.target_chapter)
  if(data.expected_draft_revision!==revision||data.expected_chapter_revision!==chapter.revision){res.end(JSON.stringify({conflict:true,draft_revision:revision,chapter_revision:chapter.revision,remote:{title:'Obra QA',chapter_title:chapter.title,content_html:chapter.content_html,word_count:chapter.word_count}}));return}
  chapter.content_html=data.next_content_html;chapter.word_count=data.next_word_count;chapter.revision++;revision++
  res.end(JSON.stringify({ok:true,conflict:false,draft_revision:revision,chapter_revision:chapter.revision,updated_at:new Date().toISOString()}));return
 }
 res.end('[]')
})
async function until(predicate){for(let i=0;i<80;i++){if(predicate())return;await new Promise(r=>setTimeout(r,100))}throw Error('fixture timeout')}
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const ctx=await browser.newContext({viewport:{width:1366,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
  await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'))
  await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
  await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
  const p=await ctx.newPage();await p.goto(origin+'/write/'+did)
  const text=p.getByRole('textbox',{name:'Texto do capítulo'});await text.waitFor()
  await p.waitForTimeout(2600);eq(calls.length,0)
  const type=async str=>{await text.click();await p.keyboard.press('Control+End');await p.keyboard.insertText(str)}
  const mirror=()=>p.evaluate(({draft,owner})=>JSON.parse(localStorage.getItem('archive-nova:writer:cloud:'+owner+':'+draft+':v2')||'null'),{draft:did,owner})
  await type(' Edição única.');await until(()=>calls.length===1);await p.waitForTimeout(2200)
  eq(calls.length,1);eq(chapters[0].content_html.includes('Edição única.'),true);eq((await mirror()).pendingSync,false)
  hold=true;await type(' Primeira em trânsito.');await until(()=>release!==null)
  await type(' Segunda durante a rede.');await p.waitForTimeout(850)
  eq(calls.length,2);eq((await mirror()).content.includes('Segunda durante a rede.'),true);eq((await mirror()).pendingSync,true)
  await p.locator('.writer-cloud-chapters').getByRole('button',{name:/Segundo capítulo QA/}).click()
  eq((await text.innerText()).includes('Segunda durante a rede.'),true);eq((await p.getByRole('textbox',{name:'Título do capítulo'}).inputValue()),'Primeiro capítulo QA')
  release();await until(()=>calls.length===3);await p.waitForTimeout(2200)
  eq(calls.length,3);eq(chapters[0].content_html.includes('Segunda durante a rede.'),true);eq(calls[2].expected_draft_revision,3)
  eq((await mirror()).pendingSync,false);eq((await mirror()).content.includes('Segunda durante a rede.'),true)
  await p.locator('.writer-cloud-chapters').getByRole('button',{name:/Segundo capítulo QA/}).click()
  await p.waitForTimeout(1800);eq(calls.length,3);eq(await text.innerText(),'Outro capítulo.')
  await ctx.setOffline(true);await type(' Edição offline.');await p.waitForTimeout(900)
  eq(calls.length,3);eq((await mirror()).pendingSync,true);eq((await mirror()).content.includes('Edição offline.'),true)
  await ctx.setOffline(false);await until(()=>calls.length===4);await p.waitForTimeout(2200)
  eq(calls.length,4);eq(chapters[1].content_html.includes('Edição offline.'),true);eq((await mirror()).pendingSync,false)
  // A newer remote revision rejects stale writes; choosing either copy must
  // update the chapter list, not resurrect the stale content on re-entry.
  chapters[1].content_html='<p>Versão remota QA.</p>';chapters[1].revision++;revision++
  await type(' Conflito local QA.');await p.getByRole('button',{name:'Manter esta versão'}).waitFor()
  eq(calls.length,5);eq((await mirror()).pendingSync,true)
  await p.getByRole('button',{name:'Manter esta versão'}).click();await until(()=>calls.length===6);await p.waitForTimeout(1500)
  eq(calls.length,6);eq(chapters[1].content_html.includes('Conflito local QA.'),true);eq((await mirror()).pendingSync,false)
  await p.locator('.writer-cloud-chapters').getByRole('button',{name:/Primeiro capítulo QA/}).click()
  await p.locator('.writer-cloud-chapters').getByRole('button',{name:/Segundo capítulo QA/}).click()
  eq((await text.innerText()).includes('Conflito local QA.'),true)
  chapters[1].content_html='<p>Escolha remota QA.</p>';chapters[1].revision++;revision++
  await type(' Outra edição QA.');await p.getByRole('button',{name:'Usar nuvem'}).waitFor();eq(calls.length,7)
  await p.getByRole('button',{name:'Usar nuvem'}).click();await p.waitForTimeout(1700)
  eq(calls.length,7);eq(await text.innerText(),'Escolha remota QA.');eq((await mirror()).pendingSync,false)
  await p.locator('.writer-cloud-chapters').getByRole('button',{name:/Primeiro capítulo QA/}).click()
  await p.locator('.writer-cloud-chapters').getByRole('button',{name:/Segundo capítulo QA/}).click()
  eq(await text.innerText(),'Escolha remota QA.')
  await ctx.close();console.log('Writer autosave assertions:',checks)
 }finally{if(release)release();await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
