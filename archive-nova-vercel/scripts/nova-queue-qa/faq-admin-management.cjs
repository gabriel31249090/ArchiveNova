/** Synthetic local FAQ editor journeys, including real Next entry point and isolated mock data. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),fs=require('node:fs'),assert=require('node:assert/strict'),axe=require('axe-core'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)},session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const base=[
{id:'1',category:'Publicação',question:'Pergunta pública QA',answer:'Resposta pública sem tradução.',position:10,published:true},
{id:'2',category:'Escrita',question:'Pergunta rascunho QA',answer:'Resposta de rascunho QA.',position:20,published:false},
{id:'3',category:'publicação',question:'Outra pergunta QA',answer:'Resposta de outro tópico.',position:30,published:true},
]
let rows=[],role='ADMIN',profileFail=false,listMode='ok',writeMode='ok',writes=[],checks=0,reads=[]
const eq=(actual,expected,label='')=>{assert.deepEqual(actual,expected,label);checks++}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,actor=Object.keys(tokens).find(id=>(req.headers.authorization||'').includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,PATCH,DELETE,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const send=(status,value)=>{res.statusCode=status;res.end(value===undefined?undefined:JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No synthetic session'})
 if(p.endsWith('/profiles'))return profileFail?send(503,{message:'QA role unavailable'}):actor?send(200,{id:actor,username:'qa_viewer',display_name:'QA Viewer',role:actor===a?role:'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/faq_items')){
  const admin=actor===a&&role==='ADMIN'
  if(req.method==='GET'){
    reads.push({actor,filter:url.searchParams.get('published')})
    if(listMode==='error')return send(503,{message:'QA unavailable'})
    return send(200,rows.filter(item=>admin&&url.searchParams.get('published')!== 'eq.true'||item.published).sort((x,y)=>x.position-y.position))
  }
  if(!admin)return send(403,{message:'QA denied'})
  const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
  writes.push({actor,method:req.method,body,id:url.searchParams.get('id')?.replace('eq.','')})
  if(writeMode==='slow')await sleep(650)
  if(writeMode==='error')return send(503,{message:'QA write failed'})
  const target=writes.at(-1).id
  if(req.method==='POST')rows.push({id:'new'+writes.length,...body})
  if(req.method==='PATCH')rows=rows.map(item=>item.id===target?{...item,...body}:item)
  if(req.method==='DELETE')rows=rows.filter(item=>item.id!==target)
  return send(204)
 }
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await sleep(250)}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const out=process.env.NOVA_QA_SCREENSHOTS;if(out)fs.mkdirSync(out,{recursive:true})
  async function open(width,theme,id=a){
    const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<500?2:1,reducedMotion:'reduce',serviceWorkers:'block',colorScheme:theme})
    if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}])
    await ctx.addInitScript(theme=>{localStorage.setItem('archiveNovaTheme',theme);localStorage.setItem('archive-nova:ui-locale:v1','en')},theme)
    const external=[];await ctx.route('**/*',r=>{const url=new URL(r.request().url());return [origin,db].includes(url.origin)?r.continue():r.abort()})
    const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/faq');return {ctx,p,errors,external}
  }
  const change=async(t,id)=>{await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
    rows=structuredClone(base);role='ADMIN';listMode='ok';writeMode='ok';writes=[];reads=[]
    const t=await open(width,theme),p=t.p,main=p.locator('main.faq-page'),panel=main.locator('.nova-faq-admin'),list=main.locator('.faq-list')
    const question=()=>panel.getByLabel('Question',{exact:true}),answer=()=>panel.getByLabel('Answer',{exact:true}),cat=()=>panel.getByLabel('Category',{exact:true}),position=()=>panel.getByLabel('Position',{exact:true})
    const article=(text)=>list.locator('article').filter({hasText:text})
    const expand=async text=>{const loc=article(text).locator('button').first();if(await loc.getAttribute('aria-expanded')==='false')await loc.click()}
    const audit=async (state,scope='.nova-faq-admin')=>{
      await p.evaluate(()=>document.activeElement?.blur());const loc=p.locator(scope);await loc.evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await p.waitForTimeout(100);await p.evaluate(axe.source)
      const result=await p.evaluate(async sel=>{const r=await window.axe.run(document.querySelector(sel),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.length}},scope)
      console.log('AXE',width,theme,state,JSON.stringify(result));eq(result.violations.length,0);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);if(out)await p.screenshot({path:out+'/faq-admin-'+width+'-'+theme+'-'+state+'.png',animations:'disabled',fullPage:false})
    }
    await panel.getByRole('heading',{name:'New question'}).waitFor();await list.getByText('Pergunta rascunho QA',{exact:false}).waitFor()
    eq(await panel.getByLabel('Published',{exact:true}).isChecked(),false)
    eq(await list.locator('article').count(),3);eq(reads.some(x=>x.actor===a&&!x.filter),true)
    eq(await p.locator('.nova-faq-index>a').evaluateAll(nodes=>nodes.every(n=>document.getElementById(decodeURIComponent(n.getAttribute('href').slice(1))))),true)
    eq(await p.locator('.nova-faq-index>a').evaluateAll(nodes=>new Set(nodes.map(n=>n.getAttribute('href'))).size===nodes.length),true);eq(await p.locator('.nova-faq-index>a').first().getAttribute('href'),'#faq-publica%C3%A7%C3%A3o');await audit('new-en')
    const draftFilter=list.getByRole('button',{name:'Drafts 1',exact:true});await draftFilter.focus();await draftFilter.press('Enter')
    eq(await draftFilter.getAttribute('aria-pressed'),'true');eq(await list.locator('article').count(),1);eq(await list.getByText('Pergunta rascunho QA',{exact:false}).count(),1)
    await main.getByRole('searchbox').fill('missing qa');await list.getByRole('heading',{name:'Nothing found'}).waitFor();eq(await list.locator('article').count(),0);await main.getByRole('searchbox').fill('')
    await list.getByRole('button',{name:'All 3',exact:true}).click();eq(await list.locator('article').count(),3)
    await cat().fill('Conta QA');await question().fill('Nova questão QA');await answer().fill('Nova resposta QA');await position().fill('50')
    await expand('Pergunta rascunho QA');await article('Pergunta rascunho QA').getByRole('button',{name:'Edit',exact:true}).click()
    eq(await panel.evaluate(e=>document.activeElement===e),true);eq(await question().inputValue(),'Pergunta rascunho QA');await answer().fill('Edição local preservada QA')
    await panel.getByRole('button',{name:'New question',exact:true}).click();eq(await question().inputValue(),'Nova questão QA');eq(await answer().inputValue(),'Nova resposta QA')
    await article('Pergunta rascunho QA').getByRole('button',{name:'Edit',exact:true}).click();eq(await answer().inputValue(),'Edição local preservada QA')
    await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await panel.getByRole('heading',{name:'Editar pergunta'}).waitFor();eq(await panel.getByLabel('Resposta',{exact:true}).inputValue(),'Edição local preservada QA');eq(await panel.getByLabel('Pergunta',{exact:true}).inputValue(),'Pergunta rascunho QA');await audit('editing-pt')
    await p.getByRole('button',{name:'English',exact:true}).click();await panel.getByRole('heading',{name:'Edit question'}).waitFor()
    writeMode='error';await panel.getByRole('button',{name:'Save changes'}).click();await panel.getByText('Could not save. Your draft has been kept.').waitFor();eq(await answer().inputValue(),'Edição local preservada QA');eq(writes.length,1);eq(writes[0].body.answer,'Edição local preservada QA');eq(writes[0].body.published,false);await audit('error-en')
    writeMode='slow';await panel.getByRole('button',{name:'Save changes'}).click();await panel.getByText('Working…').waitFor();eq(await panel.getByRole('button',{name:'Save changes'}).isDisabled(),true);eq(await answer().isDisabled(),true)
    await panel.getByText('Question updated.').waitFor();await list.getByText('Pergunta rascunho QA',{exact:false}).waitFor();eq(writes.length,2);eq(rows.find(i=>i.id==='2').answer,'Edição local preservada QA');eq(await question().inputValue(),'Nova questão QA');eq(await answer().inputValue(),'Nova resposta QA')
    writeMode='ok';listMode='error';await list.getByRole('button',{name:'Refresh FAQ'}).click();await main.getByRole('heading',{name:'Could not load the questions'}).waitFor();eq(await question().inputValue(),'Nova questão QA');eq(await panel.getByRole('button',{name:'Add to FAQ'}).isDisabled(),true);eq(await main.getByRole('heading',{name:'Nothing found'}).count(),0)
    listMode='ok';await main.getByRole('button',{name:'Try again'}).click();await list.getByText('Pergunta pública QA',{exact:false}).waitFor();eq(await answer().inputValue(),'Nova resposta QA')
    profileFail=true;await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await panel.waitFor({state:'detached'});await main.getByRole('heading',{name:'Could not load the questions'}).waitFor();profileFail=false;await main.getByRole('button',{name:'Try again'}).click();await panel.getByRole('heading',{name:'New question'}).waitFor();await list.getByText('Pergunta pública QA',{exact:false}).waitFor();eq(await question().inputValue(),'Nova questão QA');eq(await answer().inputValue(),'Nova resposta QA')
    await panel.getByRole('button',{name:'Add to FAQ'}).click();await panel.getByText('Question created.').waitFor();await list.getByText('Nova questão QA',{exact:false}).waitFor();eq(writes.length,3);eq(writes[2].body.published,false);eq(await question().inputValue(),'')
    await expand('Nova questão QA');await article('Nova questão QA').getByRole('button',{name:'Publish',exact:true}).click();await panel.getByText('Visibility updated.').waitFor();await list.getByText('Nova questão QA',{exact:false}).waitFor();eq(rows.find(i=>i.question==='Nova questão QA').published,true);eq(writes.length,4)
    await expand('Nova questão QA');await article('Nova questão QA').getByRole('button',{name:'Hide',exact:true}).click();await panel.getByText('Visibility updated.').waitFor();await list.getByText('Nova questão QA',{exact:false}).waitFor();eq(rows.find(i=>i.question==='Nova questão QA').published,false)
    await expand('Nova questão QA');await article('Nova questão QA').getByRole('button',{name:'Delete',exact:true}).click();await p.getByRole('dialog').waitFor();await p.keyboard.press('Escape');await p.getByRole('dialog').waitFor({state:'detached'});eq(writes.length,5);await sleep(100);eq(await article('Nova questão QA').getByRole('button',{name:'Delete',exact:true}).evaluate(e=>document.activeElement===e),true)
    await article('Nova questão QA').getByRole('button',{name:'Delete',exact:true}).click();await p.getByRole('dialog').getByRole('button',{name:'Delete question'}).click();await panel.getByText('Question deleted.').waitFor();await list.getByText('Nova questão QA',{exact:false}).waitFor({state:'detached'});eq(writes.length,6);eq(rows.length,3)
    await expand('Pergunta rascunho QA');await audit('list-en','.faq-list');if(width<=680){for(const h of await main.locator('.faq-contact-actions>a').evaluateAll(nodes=>nodes.map(e=>e.getBoundingClientRect().height)))eq(h>=44&&h<=80,true)}
    for(const loc of [panel.getByRole('button',{name:'Add to FAQ'}),panel.getByRole('button',{name:'Go to questions'}),article('Pergunta rascunho QA').getByRole('button',{name:'Edit',exact:true})])eq(await loc.evaluate(e=>e.getBoundingClientRect().height>=44),true)
    await cat().fill('Conta');await question().fill('Rascunho local privado QA');await answer().fill('Texto QA');await change(t,b);await list.getByText('Pergunta pública QA',{exact:false}).waitFor();await panel.waitFor({state:'detached'});eq(await list.getByText('Pergunta rascunho QA',{exact:false}).count(),0);eq(await main.getByText('Rascunho local privado QA',{exact:false}).count(),0);eq(writes.length,6)
    await change(t,a);await panel.getByRole('heading',{name:'New question'}).waitFor();eq(await question().inputValue(),'');await change(t,null);await panel.waitFor({state:'detached'});await list.getByText('Pergunta pública QA',{exact:false}).waitFor();eq(await list.getByText('Pergunta rascunho QA',{exact:false}).count(),0);eq(t.errors.length,0);await t.ctx.close()
    console.log('FAQ ADMIN',width,theme,'OK')
  }
  // Empty collection and role loss through ordinary refresh.
  rows=[];const t=await open(390,'light');await t.p.getByRole('heading',{name:'No questions yet'}).waitFor();eq(await t.p.locator('.faq-admin-panel').count(),1)
  role='USER';rows=structuredClone(base);await t.p.evaluate(()=>window.dispatchEvent(new Event('focus')));await t.p.locator('.faq-admin-panel').waitFor({state:'detached'});await t.p.getByText('Pergunta pública QA',{exact:false}).waitFor();eq(await t.p.getByText('Pergunta rascunho QA',{exact:false}).count(),0);await t.ctx.close()
  console.log('PASS',checks,'synthetic FAQ admin checks')
 }finally{await browser?.close();app?.kill();stub.closeAllConnections();stub.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
