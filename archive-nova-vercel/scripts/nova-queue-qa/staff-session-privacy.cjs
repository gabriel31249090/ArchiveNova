/** Fictional local notification accounts; no real notification data. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',dbPort=Number(process.env.NOVA_QA_DB_PORT||3119),db='http://127.0.0.1:'+dbPort,a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const target='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',report='cccccccc-cccc-4ccc-accc-cccccccccccc'
const privateUser={id:target,username:'fixture_private',display_name:'Conta privada QA',email:'secret-fixture@example.invalid',role:'USER',status:'ACTIVE',created_at:new Date(0).toISOString(),works_count:1,posts_count:2,reports_count:0}
const privateReport={id:report,work_id:target,work_title:'Obra denunciada QA',reason:'HARASSMENT',reporter_username:'fixture_reporter',details:'Relato confidencial QA',status:'OPEN',created_at:new Date(0).toISOString()}
let delay=false,writeDelay=false,ticketDelay=false,reads=[],writes=[],checks=0,roleA='ADMIN',authFail=false
const staffPolish=process.env.NOVA_QA_STAFF_POLISH==='1';let queueMode='error',selectedError=false,mutationError=false,queueFilters=[];const storedStatus={1:'OPEN',2:'CLOSED'},storedPriority={1:'URGENT',2:'LOW'}
const date=new Date(0).toISOString()
const ticket=(id,actor=a)=>({id,code:'AN-'+String(id).padStart(6,'0'),category:'BUG',priority:staffPolish&&id<3?storedPriority[id]:'NORMAL',status:staffPolish&&id<3?storedStatus[id]:'OPEN',subject:'Chamado '+(actor===a?'Alfa':'Beta')+' '+id+' QA',assigned_to:null,last_message_at:date,created_at:date,updated_at:date,requester_username:'qa_requester',requester_display_name:'Conta QA',assigned_username:null,message_count:1,unread_staff_messages:0})
const eq=(x,y)=>{assert.deepEqual(x,y);checks++},sleep=ms=>new Promise(ok=>setTimeout(ok,ms))
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor&&!authFail?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/profiles'))return actor?send(200,{id:actor,username:'qa_viewer',display_name:'QA Viewer',role:actor===a?roleA:'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/support_staff_queue')){if(actor!==a||!['ADMIN','MODERATOR'].includes(roleA))return send(403,{message:'STAFF_ONLY'});if(!staffPolish)return send(200,[ticket(1),ticket(2)]);queueFilters.push(body.status_filter);if(queueMode==='error')return send(503,{message:'QA unavailable'});if(queueMode==='slow')await sleep(650);return send(200,[ticket(1),ticket(2)].filter(t=>!body.status_filter||body.status_filter===t.status))}
 if(p.endsWith('/my_support_tickets'))return actor?send(200,[ticket(3,actor),ticket(4,actor)]):send(403,{message:'AUTH_REQUIRED'})
 if(p.endsWith('/get_support_ticket')){const id=body.target_ticket;if(ticketDelay&&id===1)await sleep(1200);if(staffPolish&&selectedError)return send(503,{message:'QA unavailable'});if(!actor||id<3&&actor!==a)return send(403,{message:'TICKET_NOT_FOUND'});return send(200,{ticket:ticket(id,id>=3?actor:a),messages:[{id:1,author_role:'USER',author_display_name:'Conta QA',body:'Mensagem privada '+(id>=3?(actor===a?'Alfa':'Beta'):'staff')+' '+id+' QA',created_at:date}]})}
 if(p.endsWith('/support_staff_update_ticket')||p.endsWith('/reply_support_ticket')){writes.push({actor,p,body});if(writeDelay)await sleep(1100);if(staffPolish){if(mutationError)return send(503,{message:'QA unavailable'});if(p.endsWith('/support_staff_update_ticket')){if(body.next_status)storedStatus[body.target_ticket]=body.next_status;if(body.next_priority)storedPriority[body.target_ticket]=body.next_priority}}return actor?send(200,null):send(403,{message:'AUTH_REQUIRED'})}
 if(p.endsWith('/nova_queue_admin_metrics'))return actor===a&&roleA==='ADMIN'?send(200,{gateEnabled:false,admissionsPaused:false,capacity:300,adaptiveEnabled:false,effectiveCapacity:300,waiting:12,admitted:0,processing:0,completedFiveMinutes:0,staleClaims:0,available:0,sampledAt:new Date().toISOString()}):send(403,{message:'ADMIN_ONLY'})
 if(p.endsWith('/admin_users')){reads.push({actor,type:'admin'});if(delay&&actor===a)await sleep(1400);return actor===a&&roleA==='ADMIN'?send(200,[privateUser]):send(403,{message:'ADMIN_ONLY'})}
 if(p.endsWith('/moderation_queue')){reads.push({actor,type:'mod'});if(delay&&actor===a)await sleep(1400);return actor===a&&['ADMIN','MODERATOR'].includes(roleA)?send(200,{items:[privateReport]}):send(403,{message:'MODERATOR_ONLY'})}
 if(p.endsWith('/nova_queue_admin_controls')||p.endsWith('/admin_set_user_role')||p.endsWith('/resolve_report')||p.endsWith('/moderate_work')){writes.push({actor,p,body});if(writeDelay)await sleep(1100);return actor===a?send(200,null):send(403,{message:'ADMIN_ONLY'})}
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser,tls
 try{
  await new Promise(ok=>stub.listen(dbPort,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  const engine=(process.env.NOVA_QA_HORIZONTAL_SCROLL==='1'||process.env.NOVA_QA_ACCOUNT_REFLOW==='1')?require('./browser-engine.cjs'):null
  if(engine)tls=await engine.fixture(3109)
  browser=engine?await engine.launch():await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(width=390,id=a,path="/admin/users",theme=null,palette=null){const ctx=await browser.newContext({...(tls?.context||{}),viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme||'light'});if(engine)await engine.isolateMockNetwork(ctx);if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:tls?.origin||origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>engine?engine.routeLocalFixture(r,tls,db):[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());if(process.env.NOVA_QA_STAFF_POLISH!=='1')await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'));if(theme)await ctx.addInitScript(({theme,palette})=>{localStorage.setItem('archiveNovaTheme',theme);if(palette)localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette,background:'default',effects:'reduced',frame:'archive'}))},{theme,palette});const p=await ctx.newPage(),rsc=[];p.on('response',resp=>{const u=new URL(resp.url());if(u.searchParams.has('_rsc'))rsc.push(u.pathname)});await p.goto((tls?.origin||origin)+path);return {ctx,p,rsc}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const admin=t=>t.p.getByText(privateUser.email,{exact:false})
  const mod=t=>t.p.getByText(privateReport.details,{exact:true})
  if(staffPolish){
   const fs=require('node:fs'),axe=require('axe-core'),out=process.env.NOVA_QA_SCREENSHOTS
   for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
    queueMode='error';selectedError=false;mutationError=false;storedStatus[1]='OPEN';storedPriority[1]='URGENT'
    const t=await open(width,a,'/sac/staff',theme),p=t.p,main=p.locator('.novacare-staff-polish'),list=main.locator('.novacare-list'),thread=main.locator('.novacare-thread')
    await main.getByRole('heading',{name:'Ticket center'}).waitFor();await list.getByText('Could not load the support queue.').waitFor()
    eq(await main.getByText('Queue empty',{exact:true}).count(),0);eq(await main.getByText('Queue unavailable',{exact:true}).count(),1)
    const audit=async state=>{await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo({top:0,behavior:'instant'})});await p.waitForTimeout(90);await p.evaluate(axe.source);const r=await p.evaluate(async()=>await window.axe.run(document.querySelector('.novacare-staff-polish'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}));console.log('STAFF AXE',width,theme,state,JSON.stringify(r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))), 'incomplete',r.incomplete.length);eq(r.violations.length,0);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);if(out){fs.mkdirSync(out,{recursive:true});await p.screenshot({path:out+'/staff-'+width+'-'+theme+'-'+state+'.png',fullPage:true,animations:'disabled'})}}
    await audit('error-en')
    queueMode='slow';await list.getByRole('button',{name:'Try again'}).click();await list.getByText('Loading tickets…').waitFor();eq(await list.getByText('Queue empty').count(),0)
    await list.getByText('Chamado Alfa 1 QA',{exact:true}).waitFor();queueMode='list';eq(await main.getByText('2 tickets loaded',{exact:true}).count(),1)
    queueMode='slow';const beforeFilters=queueFilters.length;await main.getByRole('button',{name:'Open',exact:true}).click();for(let i=0;i<50&&queueFilters.length===beforeFilters;i++)await sleep(20);eq(queueFilters.at(-1),'OPEN');queueMode='list';await main.getByRole('button',{name:'Closed',exact:true}).click();await list.getByText('Chamado Alfa 2 QA',{exact:true}).waitFor();await sleep(700);eq(await list.getByText('Chamado Alfa 1 QA',{exact:true}).count(),0);eq(queueFilters.at(-1),'CLOSED');await main.getByRole('button',{name:'All',exact:true}).click();await list.getByText('Chamado Alfa 1 QA',{exact:true}).waitFor()

    const closed=main.getByRole('button',{name:'Closed',exact:true});eq(await closed.getAttribute('aria-pressed'),'false');await closed.focus();await p.keyboard.press('Enter');await list.getByText('Chamado Alfa 2 QA',{exact:true}).waitFor();eq(await list.getByText('Chamado Alfa 1 QA',{exact:true}).count(),0);eq(await closed.getAttribute('aria-pressed'),'true');eq(queueFilters.at(-1),'CLOSED');eq(await main.getByText('1 ticket loaded',{exact:true}).count(),1)
    await main.getByRole('button',{name:'Resolved',exact:true}).click();await list.getByText('Queue empty',{exact:true}).waitFor();eq(await main.getByText('0 tickets loaded').count(),1);await audit('empty-en')
    await main.getByRole('button',{name:'All',exact:true}).click();await list.getByText('Chamado Alfa 1 QA',{exact:true}).waitFor();selectedError=true;await list.getByText('Chamado Alfa 1 QA',{exact:true}).click();await thread.getByRole('heading',{name:'Could not open this ticket.'}).waitFor();eq(await thread.getByLabel('Staff reply').count(),0);selectedError=false;await thread.getByRole('button',{name:'Try again'}).click();await thread.getByText('Mensagem privada staff 1 QA',{exact:true}).waitFor();eq(await thread.getByLabel('Ticket priority').inputValue(),'URGENT')
    eq(await thread.getByLabel('Ticket status').inputValue(),'OPEN');eq(await list.getByRole('button').first().getAttribute('aria-pressed'),'true')
    if(width<=900){await main.getByRole('button',{name:'Go to conversation'}).click();eq(await thread.evaluate(e=>document.activeElement===e),true);await thread.getByRole('button',{name:'Back to queue'}).click();eq(await list.evaluate(e=>document.activeElement===e),true)}

    const reply=thread.getByLabel('Staff reply');await reply.fill('Resposta sintética QA');eq(await thread.locator('#staff-reply-count').textContent(),'21 / 12,000')
    mutationError=true;const n=writes.length;await thread.getByRole('button',{name:'Reply as staff'}).click();await thread.getByText('Could not send the reply.').waitFor();eq(await reply.inputValue(),'Resposta sintética QA');eq(writes.length,n+1);eq(writes.at(-1).body.target_ticket,1);eq(writes.at(-1).body.message_body,'Resposta sintética QA')
    await audit('reply-error-en');mutationError=false
    await thread.getByRole('button',{name:'Reply as staff'}).click();await thread.getByText('Reply sent.').waitFor();eq(await reply.inputValue(),'');eq(writes.length,n+2)
    await thread.getByLabel('Ticket priority').selectOption('HIGH');await thread.getByText('Ticket updated.').waitFor();eq(await thread.getByLabel('Ticket priority').inputValue(),'HIGH');eq(writes.at(-1).body.next_priority,'HIGH')
    await reply.fill('Rascunho conservado QA');const before=writes.length;await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await main.getByRole('heading',{name:'Central de chamados'}).waitFor();eq(await thread.getByLabel('Resposta da equipe').inputValue(),'Rascunho conservado QA');eq(await thread.getByLabel('Prioridade do chamado').inputValue(),'HIGH');eq(writes.length,before);eq(await main.getByRole('button',{name:'Encerrado',exact:true}).count(),1);eq(await thread.getByText('Chamado atualizado.').count(),1)
    for(const loc of [main.getByRole('button',{name:'Atualizar fila'}),thread.getByRole('button',{name:'Responder como equipe'}),thread.getByLabel('Prioridade do chamado')])eq(await loc.evaluate(e=>e.getBoundingClientRect().height>=44),true)
    await audit('populated-pt')
    await change(t,b);await p.getByRole('heading',{name:'Área restrita.'}).waitFor();eq(await p.getByText('Mensagem privada staff 1 QA',{exact:true}).count(),0);eq(await p.getByLabel('Resposta da equipe').count(),0);await t.ctx.close()
   }
   return
  }
  if(process.env.NOVA_QA_ADMIN_THEME==='1'){
   const fs=require('node:fs'),path=require('node:path'),axe=require('axe-core'),out=process.env.NOVA_QA_SCREENSHOTS
   if(!out)throw Error('Set a local screenshot directory');fs.mkdirSync(out,{recursive:true})
   const results=[]
   for(const theme of ['light','dark'])for(const palette of ['classic','astral','paper','aurora','contrast','ocean','sakura','noir','forest','coffee','lavender','aero'])for(const width of ['classic','astral','contrast'].includes(palette)?[390,1366]:[390])for(const actor of [null,a]){
    const t=await open(width,actor,'/admin/users',theme,palette)
    try{
     if(actor)await admin(t).waitFor();else await t.p.getByRole('heading',{name:'Área administrativa'}).waitFor()
     const state=await t.p.evaluate(()=>{
      const root=document.documentElement,main=document.querySelector('.admin-shell'),probe=document.createElement('span');probe.hidden=true;main.append(probe)
      const resolve=token=>{probe.style.color=`var(${token})`;return getComputedStyle(probe).color}
      const bg=resolve('--bg'),fg=resolve('--text'),surface=resolve('--surface'),accent=resolve('--accent'),muted=resolve('--muted'),style=getComputedStyle(main),side=main.querySelector('.admin-sidebar'),select=main.querySelector('select'),gate=main.querySelector('.admin-gate > span'),input=main.querySelector('input[placeholder]')
      const result={theme:root.dataset.theme,palette:root.dataset.novaPalette,bg,fg,accent,surface,actualBg:style.backgroundColor,actualFg:style.color,sidebar:side?getComputedStyle(side).backgroundColor:null,select:select?getComputedStyle(select).color:null,selectBg:select?getComputedStyle(select).backgroundColor:null,gateAccent:gate?getComputedStyle(gate).color:null,muted,placeholder:input?getComputedStyle(input,'::placeholder').color:null,overflow:root.scrollWidth>innerWidth+1};probe.remove();return result
     })
     eq(state.theme,theme);eq(state.palette,palette);eq(state.actualBg,state.bg);eq(state.actualFg,state.fg);eq(state.overflow,false)
     if(actor){eq(state.sidebar,state.surface);eq(state.select,state.fg);eq(state.selectBg,state.surface);eq(state.placeholder,state.muted)}else eq(state.gateAccent,state.accent)
     await t.p.evaluate(axe.source);const audit=await t.p.evaluate(async()=>{const a=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:a.incomplete.reduce((n,v)=>n+v.nodes.length,0)}})
     const file=`${theme}-${palette}-${width}-${actor?'member':'guest'}.png`;await t.p.screenshot({path:path.join(out,file),animations:'disabled'});results.push({theme,palette,width,actor:actor?'synthetic-admin':'guest',state,audit,file})
    }finally{await t.ctx.close()}
   }
   fs.writeFileSync(path.join(out,'admin-theme.json'),JSON.stringify({checks,results,scope:'local fixture, no real accounts or writes'},null,2));eq(writes.length,0)
   console.log(JSON.stringify({adminThemeViews:results.length,violationViews:results.filter(x=>x.audit.violations.length).length,checks}));return
  }
  if(process.env.NOVA_QA_CONFIRM_FOCUS==='1'){
   const baseline=process.env.NOVA_QA_BASELINE==='1',fs=require('node:fs'),out=process.env.NOVA_QA_SCREENSHOTS
   if(out)fs.mkdirSync(out,{recursive:true})
   for(const [width,height] of [[390,844],[768,1024],[1024,768],[1366,768]])for(const theme of ['light','dark']){
    const t=await open(width,a,'/admin/users',theme);await t.p.setViewportSize({width,height});await admin(t).waitFor()
    const select=t.p.getByLabel('Cargo de @fixture_private'),dialog=t.p.getByRole('dialog'),before=writes.length
    await select.focus();await select.selectOption('MODERATOR');await dialog.waitFor()
    const cancel=dialog.getByRole('button',{name:'Cancelar',exact:true}),confirm=dialog.getByRole('button',{name:'Alterar cargo',exact:true})
    eq(await confirm.evaluate(el=>el===document.activeElement),baseline)
    if(out)await t.p.screenshot({path:out+'/'+width+'-'+theme+'-role-confirm.png'})
    if(baseline){await cancel.click();await dialog.waitFor({state:'hidden'});eq(writes.length,before);await t.ctx.close();continue}
    eq(await cancel.evaluate(el=>el===document.activeElement),true)
    await t.p.keyboard.press('Enter');await dialog.waitFor({state:'hidden'})
    eq(writes.length,before);eq(await select.inputValue(),'USER');eq(await select.evaluate(el=>el===document.activeElement),true)
    await select.selectOption('MODERATOR');await dialog.waitFor();await t.p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'})
    eq(writes.length,before);eq(await select.inputValue(),'USER')
    // Deliberate keyboard confirmation still proceeds via the
    // ordinary mocked UI. No real account or service is contacted.
    await select.selectOption('MODERATOR');await dialog.waitFor();await t.p.keyboard.press('Tab');eq(await confirm.evaluate(el=>el===document.activeElement),true)
    await t.p.keyboard.press('Enter');await dialog.waitFor({state:'hidden'})
    await t.p.getByText('Cargo atualizado.',{exact:true}).waitFor();eq(writes.length,before+1)
    await t.ctx.close()
   }
   return
  }
  if(process.env.NOVA_QA_ADMIN_NAV==='1'){
   for(const width of [320,390]){
    const t=await open(width,a,'/admin/users');await admin(t).waitFor();const details=t.p.locator('.admin-mobile-sections'),summary=details.locator('summary')
    eq(await details.evaluate(el=>el.open),false);eq(await summary.isVisible(),true)
    await summary.focus();await t.p.keyboard.press('Enter');eq(await details.evaluate(el=>el.open),true)
    const link=details.getByRole('link',{name:'Analytics',exact:true});await link.focus();await t.p.waitForTimeout(700);eq(t.rsc.filter(path=>path.startsWith('/admin/')&&path!=='/admin/users').length,0);await t.p.keyboard.press('Enter')
    await t.p.waitForURL('**/admin/analytics');await t.p.locator('.admin-content h1').filter({hasText:'Analytics'}).waitFor();eq(await details.evaluate(el=>el.open),false)
    const table=t.p.getByRole('region',{name:'Tabela administrativa com rolagem horizontal'}).first();await table.focus();eq(await table.evaluate(el=>document.activeElement===el),true);await t.ctx.close()
   }
   const t=await open(1366,a,'/admin/users');await admin(t).waitFor();eq(await t.p.locator('.admin-mobile-sections').isVisible(),false);eq(await t.p.locator('.admin-sidebar > nav').isVisible(),true);await t.p.waitForTimeout(700);eq(t.rsc.filter(path=>path.startsWith('/admin/')&&path!=='/admin/users').length,0);await t.ctx.close();eq(writes.length,0);return
  }
  if(process.env.NOVA_QA_SAC_LEGACY==='1'){const t=await open(390,a,'/sac/staff');await t.p.getByText('Chamado Alfa 1 QA',{exact:true}).waitFor();await t.p.getByText('Chamado Alfa 1 QA',{exact:true}).click();await t.p.getByText('Mensagem privada staff 1 QA',{exact:true}).waitFor();await change(t,b);await sleep(700);eq(await t.p.getByText('Mensagem privada staff 1 QA',{exact:true}).count(),1);await t.ctx.close();return}
  if(process.env.NOVA_QA_ACCOUNT_REFLOW==='1'){await require('./account-text-reflow.cjs').runAccountReflow('admin',(w,t)=>open(w,a,'/admin/users',t),t=>admin(t).waitFor(),'.admin-shell');eq(writes.length,0);return}
  if(process.env.NOVA_QA_HORIZONTAL_SCROLL==='1'){await require('./horizontal-scroll.cjs').runHorizontalScroll('admin',(w,t)=>open(w,a,'/admin/users',t),t=>admin(t).waitFor(),'.admin-table-wrap');eq(writes.length,0);return}
  if(process.env.NOVA_QA_AUTH_VISUAL==='1'){await require('./authenticated-visual.cjs').runAuthenticatedVisual('staff-session-privacy',[
...['overview','users','moderation','content','taxonomy','analytics','ads','faq','support','sac','audit','health','queue','settings'].map(name=>({name:'admin-'+name,open:(w,t)=>open(w,a,'/admin/'+name,t),ready:async t=>{await t.p.locator('.admin-content').waitFor();if(name==='users')await admin(t).waitFor();await t.p.waitForTimeout(100)},extra:name==='users'?[['confirmation',async t=>{await t.p.locator('.admin-table select').first().selectOption('MODERATOR');await t.p.getByRole('dialog').waitFor()}]]:undefined})),
{name:'staff-moderation',open:(w,t)=>open(w,a,'/moderation',t),ready:t=>mod(t).waitFor(),extra:[['confirmation',async t=>{await t.p.getByRole('button',{name:'Ocultar obra',exact:true}).click();await t.p.getByRole('dialog').waitFor()}]]},
{name:'staff-sac',open:(w,t)=>open(w,a,'/sac/staff',t),ready:async t=>{await t.p.getByText('Chamado Alfa 1 QA',{exact:true}).waitFor();await t.p.getByText('Chamado Alfa 1 QA',{exact:true}).click();await t.p.getByText('Mensagem privada staff 1 QA',{exact:true}).waitFor()}}
],{check:()=>{eq(writes.length,0)}});return}
  if(process.env.NOVA_QA_LEGACY==='1'){
   const t=await open();await admin(t).waitFor();await change(t,b);await t.p.waitForTimeout(700);eq(await admin(t).count(),1);await t.ctx.close()
   const m=await open(390,a,'/moderation');await mod(m).waitFor();await change(m,b);await m.p.waitForTimeout(700);eq(await mod(m).count(),1);await m.ctx.close();return
  }
  for(const width of [320,390,1366]){
   const t=await open(width);await admin(t).waitFor();await t.p.locator('.admin-table select').first().selectOption('MODERATOR');await t.p.getByRole('dialog').waitFor();await change(t,b);await t.p.getByRole('heading',{name:'Acesso negado'}).waitFor();eq(await admin(t).count(),0);eq(await t.p.getByRole('dialog').count(),0);await change(t,a);await admin(t).waitFor();await change(t,null);await t.p.getByRole('heading',{name:'Área administrativa'}).waitFor();eq(await admin(t).count(),0);await t.ctx.close()
   const m=await open(width,a,'/moderation');await mod(m).waitFor();await m.p.getByRole('button',{name:'Ocultar obra',exact:true}).click();await m.p.getByRole('dialog').waitFor();await change(m,b);await m.p.getByRole('heading',{name:'Você não tem acesso à moderação.'}).waitFor();eq(await mod(m).count(),0);eq(await m.p.getByRole('dialog').count(),0);await change(m,a);await mod(m).waitFor();await change(m,null);await m.p.getByRole('heading',{name:'Área restrita.'}).waitFor();eq(await mod(m).count(),0);await m.ctx.close()
  }eq(writes.length,0)
  const q=await open(390,a,'/admin/queue');await q.p.getByRole('spinbutton',{name:'Limite de vagas'}).waitFor();await q.p.getByRole('spinbutton',{name:'Limite de vagas'}).fill('110');await q.p.getByRole('button',{name:'Aplicar alterações'}).click();await q.p.getByRole('dialog').waitFor();await change(q,b);await q.p.getByRole('heading',{name:'Acesso negado'}).waitFor();eq(await q.p.getByRole('dialog').count(),0);eq(await q.p.getByRole('spinbutton',{name:'Limite de vagas'}).count(),0);eq(writes.length,0);await q.ctx.close()
  const demoted=await open();await admin(demoted).waitFor();roleA='USER';await demoted.p.evaluate(()=>window.dispatchEvent(new Event('focus')));await demoted.p.getByRole('heading',{name:'Acesso negado'}).waitFor();eq(await admin(demoted).count(),0);await demoted.ctx.close();roleA='ADMIN'
  const invalid=await open();await admin(invalid).waitFor();authFail=true;await invalid.p.getByRole('button',{name:'Buscar',exact:true}).click();await invalid.p.getByRole('heading',{name:/Acesso negado|Área administrativa/}).waitFor();eq(await admin(invalid).count(),0);await invalid.ctx.close();authFail=false
  for(const [path,marker,denied,type] of [['/admin/users',admin,'Acesso negado','admin'],['/moderation',mod,'Você não tem acesso à moderação.','mod']]){delay=true;const start=reads.length,t=await open(390,a,path);for(let i=0;i<60&&!reads.slice(start).some(x=>x.actor===a&&x.type===type);i++)await sleep(25);eq(reads.slice(start).some(x=>x.actor===a&&x.type===type),true);await change(t,b);await t.p.getByRole('heading',{name:denied}).waitFor();await t.p.waitForTimeout(1500);eq(await marker(t).count(),0);await t.ctx.close();delay=false}
  for(const width of [320,390,1366]){
    const t=await open(width,a,'/sac/staff');await t.p.getByText('Chamado Alfa 1 QA',{exact:true}).waitFor();ticketDelay=true
    await t.p.getByText('Chamado Alfa 1 QA',{exact:true}).click();await t.p.getByText('Chamado Alfa 2 QA',{exact:true}).click();await t.p.getByText('Mensagem privada staff 2 QA',{exact:true}).waitFor();await sleep(1300);eq(await t.p.getByText('Mensagem privada staff 1 QA',{exact:true}).count(),0);ticketDelay=false
    await t.p.getByLabel('Resposta da equipe').fill('rascunho confidencial QA');await change(t,b);await t.p.getByRole('heading',{name:'Área restrita.'}).waitFor();eq(await t.p.getByText('Mensagem privada staff 2 QA',{exact:true}).count(),0);eq(await t.p.getByLabel('Resposta da equipe').count(),0)
    await change(t,a);await t.p.getByText('Chamado Alfa 1 QA',{exact:true}).waitFor();await t.p.getByText('Chamado Alfa 1 QA',{exact:true}).click();await t.p.getByText('Mensagem privada staff 1 QA',{exact:true}).waitFor();eq(await t.p.getByLabel('Resposta da equipe').inputValue(),'');await change(t,null);await t.p.getByRole('heading',{name:'Área restrita.'}).waitFor();eq(await t.p.getByText('Mensagem privada staff 1 QA',{exact:true}).count(),0);await t.ctx.close()
    const u=await open(width,a,'/sac');await u.p.getByText('Chamado Alfa 3 QA',{exact:true}).waitFor();await u.p.getByText('Chamado Alfa 3 QA',{exact:true}).click();await u.p.getByText('Mensagem privada Alfa 3 QA',{exact:true}).waitFor();await u.p.getByLabel('Resposta ao chamado').fill('rascunho privado Alfa QA');await change(u,b);await u.p.getByText('Chamado Beta 3 QA',{exact:true}).waitFor();eq(await u.p.getByText('Mensagem privada Alfa 3 QA',{exact:true}).count(),0);await u.p.getByText('Chamado Beta 3 QA',{exact:true}).click();await u.p.getByText('Mensagem privada Beta 3 QA',{exact:true}).waitFor();eq(await u.p.getByLabel('Resposta ao chamado').inputValue(),'');await u.ctx.close()
  }
  const m=await open(390,a,'/sac/staff');await m.p.getByText('Chamado Alfa 1 QA',{exact:true}).waitFor();await m.p.getByText('Chamado Alfa 1 QA',{exact:true}).click();await m.p.getByText('Mensagem privada staff 1 QA',{exact:true}).waitFor();await m.p.getByLabel('Resposta da equipe').fill('Resposta Alfa QA');writeDelay=true;const n=writes.length;await m.p.getByRole('button',{name:'Responder como equipe'}).click();for(let i=0;i<60&&writes.length===n;i++)await sleep(25);eq(writes.length,n+1);eq(writes.at(-1).actor,a);await change(m,b);await m.p.getByRole('heading',{name:'Área restrita.'}).waitFor();await sleep(1300);eq(await m.p.getByText('Mensagem privada staff 1 QA',{exact:true}).count(),0);eq(writes.length,n+1);await m.ctx.close();writeDelay=false
  const u=await open(390,a,'/sac');await u.p.getByText('Chamado Alfa 3 QA',{exact:true}).waitFor();await u.p.getByText('Chamado Alfa 3 QA',{exact:true}).click();await u.p.getByText('Mensagem privada Alfa 3 QA',{exact:true}).waitFor();await u.p.getByLabel('Resposta ao chamado').fill('Resposta antiga QA');writeDelay=true;const r=writes.length;await u.p.getByRole('button',{name:'Enviar resposta'}).click();for(let i=0;i<60&&writes.length===r;i++)await sleep(25);eq(writes.at(-1).body.target_ticket,3);await u.p.getByText('Chamado Alfa 4 QA',{exact:true}).click();await u.p.getByText('Mensagem privada Alfa 4 QA',{exact:true}).waitFor();await u.p.getByLabel('Resposta ao chamado').fill('Novo rascunho QA');await sleep(1400);eq(await u.p.getByLabel('Resposta ao chamado').inputValue(),'Novo rascunho QA');eq(await u.p.getByText('Mensagem privada Alfa 3 QA',{exact:true}).count(),0);eq(writes.length,r+1);await u.ctx.close();writeDelay=false
 }finally{await browser?.close();await tls?.close();app?.kill();stub.close();console.log('Staff viewer lifecycle assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
