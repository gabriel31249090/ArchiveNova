const {auditModal}=require('./modal-accessibility.cjs')
/** Fictional local author accounts; no real author or manuscript data. */
const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const widA='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',widB='ffffffff-ffff-4fff-afff-ffffffffffff',did='cccccccc-cccc-4ccc-accc-cccccccccccc',cid='dddddddd-dddd-4ddd-addd-dddddddddddd',invite='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const who=id=>id===a?'Alfa':'Beta',date=new Date(0).toISOString()
const draft=id=>({id:did,title:'Rascunho privado '+who(id)+' QA',revision:1,created_at:date,updated_at:date,chapter_count:1,word_count:10,first_chapter_title:'Capítulo QA'})
const work=id=>({id:id===a?widA:widB,creator_id:id,title:'Obra privada '+who(id)+' QA',summary:'Sinopse privada '+who(id)+' QA',visibility:'PRIVATE',status:'ONGOING',rating:'GENERAL',fandoms:['QA'],tags:[],word_count:10,chapter_count:1,author_username:'qa_'+who(id).toLowerCase(),updated_at:date,created_at:date})
const chapter=id=>({id:cid,work_id:id===a?widA:widB,chapter_number:1,title:'Capítulo privado '+who(id)+' QA',content:'<p>Texto privado '+who(id)+' QA</p>',status:'DRAFT',word_count:10,created_at:date,updated_at:date})
let delay=false,writeDelay=false,reads=[],writes=[],checks=0,admin=true,mutationError=null
const publicErrorMode=process.env.NOVA_QA_PUBLIC_ERRORS==='1',privateFixtureMarker='QA_FICTIONAL_PROVIDER_DETAIL'
const eq=(x,y)=>{assert.deepEqual(x,y);checks++},sleep=ms=>new Promise(r=>setTimeout(r,ms))
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/profiles'))return actor?send(200,{id:actor,username:'qa_'+who(actor).toLowerCase(),display_name:'Autor '+who(actor),role:actor===a&&admin&&(process.env.NOVA_QA_SUPPORT==='1'||process.env.NOVA_QA_LEGACY_SUPPORT==='1'||process.env.NOVA_QA_AUTH_VISUAL==='1')?'ADMIN':'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/creator_support_profiles')||p.endsWith('/project_support_config')){
   const project=p.endsWith('/project_support_config')
   if(req.method==='POST'){writes.push({actor,p,body});return send(200,[])}
   reads.push({actor,type:project?'project-support':'creator-support'})
   if(delay&&actor===a)await sleep(1300)
   if(!actor||project&&(actor!==a||!admin))return send(403,{})
   return send(200,[{user_id:actor,id:project?1:undefined,enabled:false,message:project?'Fixture do projeto QA':'Configuração '+who(actor)+' QA',pix_key:project?'project@example.invalid':who(actor).toLowerCase()+'@example.invalid',pix_receiver_name:'Fictício QA',pix_city:'CIDADE QA',paypal_url:'',ko_fi_url:'',mercado_pago_url:'',other_label:'',other_url:''}])
 }
 if(p.endsWith('/my_writer_drafts')){reads.push({actor,type:'drafts'});if(delay&&actor===a)await sleep(1300);return actor?send(200,[draft(actor)]):send(403,{})}
 if(p.endsWith('/chapter_version_history')){reads.push({actor,type:'versions'});return actor?send(200,[{id:did,chapter_id:cid,chapter_number:1,chapter_title:'Versão privada '+who(actor)+' QA',version_number:2,word_count:20,status:'DRAFT',created_at:date}]):send(403,{})}
 if(p.endsWith('/creator_analytics')){reads.push({actor,type:'analytics'});if(delay&&actor===a)await sleep(1300);return actor?send(200,{chapters:[{id:cid,work_id:work(actor).id,work_title:'Métrica privada '+who(actor)+' QA',chapter_number:1,title:'Capítulo QA',hits:5,unique_30d:4,retention:70}],sources:[{source:'QA',hits:5}]}):send(403,{})}
 if(p.endsWith('/creator_comment_center')){reads.push({actor,type:'comments'});if(delay&&actor===a)await sleep(1300);return actor?send(200,[{id:cid,chapter_id:cid,parent_id:null,body:'Comentário privado '+who(actor)+' QA',created_at:date,work_id:work(actor).id,work_title:'Obra QA',chapter_number:1,chapter_title:'Capítulo QA',user_id:actor,username:'leitor_qa',display_name:'Leitor QA'},{id:did,chapter_id:cid,parent_id:null,body:'Segundo comentário '+who(actor)+' QA',created_at:date,work_id:work(actor).id,work_title:'Obra QA',chapter_number:2,chapter_title:'Capítulo QA',user_id:actor,username:'leitor_qa',display_name:'Leitor QA'}]):send(403,{})}
 if(p.endsWith('/creator_dashboard'))return actor?send(200,{totals:{works:1,drafts:1},works:[work(actor)],top_works:[work(actor)],recent_comments:[]}):send(403,{})
 if(p.endsWith('/public_work_cards')){
   const id=url.searchParams.get('id');reads.push({actor,type:'works'})
   if(!actor||id&&id!=='eq.'+work(actor).id)return send(200,[])
   return send(200,[work(actor)])
 }
 if(p.endsWith('/chapters')){reads.push({actor,type:'chapters'});return actor?send(200,publicErrorMode?[chapter(actor),{...chapter(actor),id:'99999999-9999-4999-8999-999999999999',chapter_number:2,title:'Segundo capítulo QA'}]:[chapter(actor)]):send(403,{})}
 if(p.endsWith('/writer_beta_preview')){reads.push({actor,type:'beta'});return actor===a?send(200,{draft_id:did,title:'Leitura beta privada Alfa QA',invite_id:cid,chapters:[{id:cid,title:'Capítulo beta QA',position:1,content_html:'<p>Segredo beta Alfa QA</p>',word_count:10}]}):send(403,{message:'INVITE_NOT_CLAIMED'})}
 if(/restore_chapter_version$|schedule_chapter$|creator_reply_comment$|create_writer_draft$|rename_writer_draft$|delete_writer_draft$|duplicate_writer_draft$|writer_beta_claim$|writer_claim_beta_invite$|writer_beta_leave_feedback$|update_work$|update_chapter$|delete_chapter$|reorder_chapters$|add_chapter$|delete_work$/.test(p)){
   writes.push({actor,p,body});if(writeDelay)await sleep(1200)
   if(mutationError)return send(400,{code:'P0001',message:mutationError,details:privateFixtureMarker,hint:privateFixtureMarker})
   return p.endsWith('/create_writer_draft')?send(200,{id:did}):send(200,null)
 }
 if(p.endsWith('/get_writer_draft'))return actor?send(200,{...draft(actor),chapters:[{id:cid,title:'Capítulo QA',content_html:'<p>Texto na nuvem QA</p>',revision:1,position:1,word_count:5,updated_at:date}]}):send(403,{})
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser,fixture
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3109);browser=await engine.launch()
  async function open(width=390,id=a,path="/write",seed=null,theme=null){const ctx=await browser.newContext({...fixture.context,viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme||'light'});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:fixture.origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx);if(theme)await ctx.addInitScript(theme=>{localStorage.setItem('archiveNovaTheme',theme)},theme);if(seed)await ctx.addInitScript(({key,value})=>{if(!sessionStorage.getItem('qaSeed')){localStorage.setItem(key,JSON.stringify(value));sessionStorage.setItem('qaSeed','1')}},seed);const p=await ctx.newPage();await p.goto(fixture.origin+path);return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:fixture.origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  if(process.env.NOVA_QA_CONFIRM_FOCUS==='1'){
    const baseline=process.env.NOVA_QA_EXPECT_LEGACY==='1'
    for(const [width,theme] of baseline?[[390,'dark']]:[[320,'light'],[390,'dark'],[1366,'light'],[1366,'dark']]){
      const t=await open(width,a,'/works/'+widA+'/manage',null,theme),p=t.p;await p.getByLabel('Título',{exact:true}).waitFor();await p.locator('.manage-sidebar nav button').nth(1).click()
      const trigger=p.locator('.chapter-manager-card').first().getByRole('button',{name:'Excluir capítulo',exact:true}),dialog=p.getByRole('dialog'),cancel=dialog.getByRole('button',{name:'Cancelar',exact:true}),confirm=dialog.getByRole('button',{name:'Excluir capítulo',exact:true})
      await trigger.focus();await trigger.press('Enter');await dialog.waitFor();await p.waitForTimeout(160)
      if(baseline){console.log({width,focusOnDelete:await confirm.evaluate(el=>el===document.activeElement)});await cancel.click();await t.ctx.close();continue}
      eq(await cancel.evaluate(el=>el===document.activeElement),true);const before=writes.length
      eq(await auditModal(p,dialog,'confirmation-'+theme),0)
      if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,`confirm-safe-${engine.name}-${width}-${theme}.png`)})
      await p.keyboard.press('Enter');await dialog.waitFor({state:'hidden'});eq(writes.length,before);eq(await p.locator('.chapter-manager-card').count(),1);await p.waitForFunction(el=>el===document.activeElement,await trigger.elementHandle())
      await trigger.press('Enter');await dialog.waitFor();eq(await cancel.evaluate(el=>el===document.activeElement),true);await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});eq(writes.length,before)
      // An explicit click still performs the requested action in the fictional stub.
      mutationError='QA_DECLINED';await trigger.focus();await trigger.press('Enter');await dialog.waitFor();await confirm.click();await p.locator('.manage-alert.error').waitFor();eq(writes.length,before+1);eq(writes.at(-1).p.endsWith('/delete_chapter'),true);eq(await p.locator('.chapter-manager-card').count(),1);mutationError=null
      await t.ctx.close()
    }
    console.log('Destructive-confirmation keyboard checks:',checks,'baseline',baseline);return
  }
  if(publicErrorMode){
    const baseline=process.env.NOVA_QA_EXPECT_LEGACY==='1'
    for(const theme of baseline?['light']:['light','dark'])for(const width of baseline?[390]:[320,1366]){
      const t=await open(width,a,'/works/'+widA+'/manage',null,theme),p=t.p,logs=[];p.on('console',m=>logs.push(m.text()))
      const title=p.getByLabel('Título',{exact:true});await title.waitFor();await title.fill('Título fictício editado QA');const save=p.getByRole('button',{name:'Salvar alterações',exact:true}),alert=p.locator('.manage-alert.error')
      mutationError=privateFixtureMarker;await save.click()
      if(baseline){await alert.waitFor();eq((await alert.innerText()).includes(privateFixtureMarker),true);eq(logs.some(x=>x.includes(privateFixtureMarker)),true);await t.ctx.close();continue}
      const noLeak=async expected=>{await p.waitForFunction(msg=>document.querySelector('.manage-alert.error')?.textContent===msg,expected);eq(await alert.innerText(),expected);eq(await p.getByText(privateFixtureMarker,{exact:false}).count(),0);eq(logs.some(x=>x.includes(privateFixtureMarker)),false)}
      await noLeak('Não foi possível salvar a obra. Revise os dados e tente novamente.');eq(logs.some(s=>s==='[Archive Nova] UI operation failed: work-update'),true);eq(await title.inputValue(),'Título fictício editado QA');eq(await save.isEnabled(),true)
      mutationError='FANDOM_REQUIRED';await save.click();await noLeak('Adicione pelo menos um fandom à obra.')
      mutationError=privateFixtureMarker;await p.locator('.manage-sidebar nav button').nth(1).click()
      const chapter=p.locator('.chapter-manager-card').first();await chapter.getByRole('button',{name:'Salvar capítulo',exact:true}).click();await noLeak('Não foi possível salvar o capítulo. Seu editor continua aberto.');eq(await chapter.locator('input').first().inputValue(),'Capítulo privado Alfa QA')
      await p.getByRole('button',{name:/Novo capítulo/}).click();const create=p.locator('.new-chapter-card');await create.locator('[contenteditable=true]').fill('Texto fictício do novo capítulo QA');await create.getByRole('button',{name:'Adicionar capítulo',exact:true}).click();await noLeak('Não foi possível adicionar o capítulo. Revise os dados e tente novamente.');eq(await create.locator('[contenteditable=true]').innerText(),'Texto fictício do novo capítulo QA');await create.getByRole('button',{name:'Cancelar',exact:true}).click()
      await chapter.getByRole('button',{name:'Excluir capítulo',exact:true}).click();await p.getByRole('dialog').getByRole('button',{name:'Excluir capítulo',exact:true}).click();await noLeak('Não foi possível excluir o capítulo. Tente novamente.');eq(await p.locator('.chapter-manager-card').count(),2)
      await chapter.getByRole('button',{name:'↓',exact:true}).click();await noLeak('Não foi possível reordenar os capítulos. A lista será atualizada.');await p.getByText('Capítulo privado Alfa QA',{exact:true}).first().waitFor();eq((await p.locator('.chapter-manager-card').first().innerText()).includes('Capítulo privado Alfa QA'),true)
      await p.locator('.manage-sidebar nav button').nth(2).click();await p.locator('.danger-zone-card input').fill('Obra privada Alfa QA');await p.locator('.danger-zone-card').getByRole('button',{name:'Excluir obra',exact:true}).click();await p.getByRole('dialog').getByRole('button',{name:'Excluir obra',exact:true}).click();await noLeak('Não foi possível excluir a obra. Tente novamente.');eq(new URL(p.url()).pathname,'/works/'+widA+'/manage')
      await p.evaluate(require('axe-core').source);const audit=await p.evaluate(async()=>{const a=await window.axe.run(document.querySelector('.manage-page'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:a.incomplete.reduce((n,v)=>n+v.nodes.length,0)}});console.log(JSON.stringify({width,theme,audit}));eq(audit.violations.length,0);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'work-error-'+theme+'-'+width+'.png')})
      await t.ctx.close()
    }
    eq(writes.length,baseline?1:28);eq(writes.every(w=>w.actor===a),true);return
  }
  const creatorSupport=t=>t.p.locator('form').first()
  const projectSupport=t=>t.p.locator('.project-support-admin')
  if(process.env.NOVA_QA_LEGACY_SUPPORT==='1'){
    const t=await open(390,a,'/settings/support');await creatorSupport(t).getByLabel('Chave PIX').waitFor();await t.p.waitForFunction(()=>document.querySelector('form input[placeholder*="telefone"]')?.value==='alfa@example.invalid')
    await change(t,b);await sleep(650);eq(await creatorSupport(t).getByLabel('Chave PIX').inputValue(),'alfa@example.invalid');eq(await projectSupport(t).count(),1);await t.ctx.close();return
  }
  if(process.env.NOVA_QA_SUPPORT==='1'){
    for(const width of [320,390,1366]){
      const t=await open(width,a,'/settings/support');await t.p.waitForFunction(()=>document.querySelector('form input[placeholder*="telefone"]')?.value==='alfa@example.invalid');await projectSupport(t).waitFor()
      await creatorSupport(t).getByLabel('Mensagem para leitores').fill('Rascunho privado Alfa QA');await change(t,b)
      await t.p.waitForFunction(()=>document.querySelector('form input[placeholder*="telefone"]')?.value==='beta@example.invalid')
      eq(await creatorSupport(t).getByLabel('Mensagem para leitores').inputValue(),'Configuração Beta QA');eq(await projectSupport(t).count(),0)
      await change(t,null);await t.p.getByRole('heading',{name:'Entre para acessar suas opções de apoio.'}).waitFor();eq(await t.p.locator('form').count(),0);await t.ctx.close()
    }
    eq(writes.length,0)
    const o=await open(390,a,'/settings/support');await projectSupport(o).waitFor();admin=false;await o.p.evaluate(()=>window.dispatchEvent(new Event('focus')));await projectSupport(o).waitFor({state:'detached'});eq(await projectSupport(o).count(),0);await o.ctx.close();admin=true
    const q=await open(390,b,'/settings/support');await creatorSupport(q).getByLabel('Chave PIX').waitFor();await creatorSupport(q).getByLabel('Mensagem para leitores').fill('Configuração fictícia alterada');await creatorSupport(q).getByRole('button',{name:'Salvar meu apoio'}).click();await q.p.getByText('Configurações de apoio salvas.',{exact:true}).waitFor();eq(writes.length,1);eq(writes[0].actor,b);eq(writes[0].body.user_id,b);eq(writes[0].body.enabled,false);await q.ctx.close();return
  }
  const writer=(t,id)=>t.p.getByRole('heading',{name:'Rascunho privado '+who(id)+' QA',exact:true})
  const studio=(t,id)=>t.p.getByText('Rascunho privado '+who(id)+' QA',{exact:true}).first()
  const works=(t,id)=>t.p.getByRole('heading',{name:'Obra privada '+who(id)+' QA',exact:true})
  const manage=t=>t.p.getByLabel('Título',{exact:true})
  const beta=t=>t.p.getByText('Segredo beta Alfa QA',{exact:true})
  const analytics=(t,id)=>t.p.getByText('Métrica privada '+who(id)+' QA',{exact:true})
  const comments=(t,id)=>t.p.getByText('Comentário privado '+who(id)+' QA',{exact:true})
  const version=(t,id)=>t.p.getByRole('heading',{name:'Capítulo 1: Versão privada '+who(id)+' QA',exact:true})
  const schedule=(t,id)=>t.p.getByText('01 · Capítulo privado '+who(id)+' QA',{exact:true})
  const extras=[['/dashboard/analytics',analytics],['/dashboard/comments',comments],['/works/'+widA+'/versions',version],['/works/'+widA+'/schedule',schedule]]
  if(process.env.NOVA_QA_LEGACY_EXTRAS==='1'){
    for(const [path,marker] of extras){const t=await open(390,a,path);await marker(t,a).waitFor();await change(t,b);await sleep(650);eq(await marker(t,a).count(),1);await t.ctx.close()}return
  }
  if(process.env.NOVA_QA_EXTRAS==='1'){
    for(const width of [320,390,1366]){
      for(const [path,marker] of extras){
       const t=await open(width,a,path);await marker(t,a).waitFor()
       if(path.endsWith('comments')){await t.p.getByRole('button',{name:'Responder',exact:true}).first().click();await t.p.getByLabel('Sua resposta').fill('Rascunho privado QA')}
       if(path.endsWith('versions')){await t.p.getByRole('button',{name:'Restaurar',exact:true}).click();await t.p.getByRole('dialog').waitFor()}
       if(path.endsWith('schedule'))await t.p.locator('input[type=datetime-local]').fill('2027-01-10T12:30')
       await change(t,b)
       if(path.startsWith('/works')){await t.p.getByRole('heading',{name:/Somente o autor|Obra não encontrada/}).waitFor();eq(await t.p.getByRole('dialog').count(),0);eq(await t.p.locator('input[type=datetime-local]').count(),0)}else await marker(t,b).waitFor()
       eq(await marker(t,a).count(),0)
       if(path.endsWith('comments'))eq(await t.p.getByLabel('Sua resposta').count(),0)
       await change(t,null);await t.p.getByRole('heading',{name:/Entre para acessar/}).waitFor();eq(await marker(t,b).count(),0);await t.ctx.close()
      }
    }
    eq(writes.length,0)
    delay=true;const offset=reads.length,t=await open(390,a,'/dashboard/analytics');for(let i=0;i<60&&!reads.slice(offset).some(x=>x.actor===a&&x.type==='analytics');i++)await sleep(25);await change(t,b);await analytics(t,b).waitFor();await sleep(1500);eq(await analytics(t,a).count(),0);await t.ctx.close();delay=false
    const c=await open(390,a,'/dashboard/comments');await comments(c,a).waitFor();await c.p.getByRole('button',{name:'Responder',exact:true}).first().click();await c.p.getByLabel('Sua resposta').fill('Resposta QA Alfa');writeDelay=true
    await c.p.getByRole('button',{name:'Responder',exact:true}).first().click();for(let i=0;i<60&&!writes.length;i++)await sleep(25);eq(writes.length,1);eq(writes[0].actor,a);await change(c,b);await comments(c,b).waitFor();await c.p.getByRole('button',{name:'Responder',exact:true}).first().click();await c.p.getByLabel('Sua resposta').fill('Resposta QA Beta');await sleep(1450);eq(await c.p.getByLabel('Sua resposta').inputValue(),'Resposta QA Beta');await c.ctx.close();writeDelay=false
    const v=await open(390,a,'/works/'+widA+'/versions');await version(v,a).waitFor();await v.p.getByRole('button',{name:'Restaurar',exact:true}).click();await v.p.getByRole('button',{name:'Restaurar versão',exact:true}).click();await v.p.getByText('Versão restaurada.',{exact:true}).waitFor();eq(writes.at(-1).actor,a);eq(writes.at(-1).body.target_version,did);await v.ctx.close()
    const q=await open(390,a,'/works/'+widA+'/schedule');await schedule(q,a).waitFor();const input=q.p.locator('input[type=datetime-local]');await input.fill('2027-01-10T12:30');const expected=await input.evaluate(x=>new Date(x.value).toISOString());await q.p.getByRole('button',{name:'Agendar',exact:true}).click();await q.p.getByText('Publicação agendada.',{exact:true}).waitFor();eq(writes.at(-1).actor,a);eq(writes.at(-1).body.target_chapter,cid);eq(writes.at(-1).body.publish_at,expected);await q.ctx.close();return
  }
  const paths=[['/write',writer],['/dashboard/works',works],['/dashboard',studio],['/works/'+widA+'/manage',manage],['/beta/'+invite,beta]]
  async function ready(t,path,marker,id=a){if(path==='/dashboard'){await t.p.getByRole('button',{name:/Rascunhos/}).first().click()}await marker(t,id).waitFor()}
  if(process.env.NOVA_QA_AUTH_VISUAL==='1'){
    const fs=require('node:fs'),path=require('node:path'),axe=require('axe-core'),out=process.env.NOVA_QA_SCREENSHOTS
    if(!out)throw Error('Set local screenshot directory')
    fs.mkdirSync(out,{recursive:true});const results=[]
    const all=[...paths,...extras,['/settings/support',t=>creatorSupport(t).getByLabel('Chave PIX')]].map(x=>x)
    // All routes use account A and fictional records; no mutation is permitted.
    for(const theme of ['light','dark'])for(const width of [320,390,1366])for(const [route,marker] of all){
      const t=await open(width,a,route,null,theme),page=t.p
      if(route==='/settings/support'){await creatorSupport(t).getByLabel('Chave PIX').waitFor();await projectSupport(t).waitFor()}
      else await ready(t,route,marker)
      const inspect=async(state)=>{
        await page.evaluate(axe.source)
        const result=await page.evaluate(async()=>({layout:{width:innerWidth,scroll:document.documentElement.scrollWidth,theme:document.documentElement.dataset.theme,text:document.body.innerText.trim().length},audit:await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})}))
        const file=theme+'-'+width+'-'+route.slice(1).replaceAll('/','--')+'-'+state+'.png'
        await page.screenshot({path:path.join(out,file),animations:'disabled'})
        results.push({route,state,theme,width,file,layout:result.layout,violations:result.audit.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:result.audit.incomplete.reduce((n,v)=>n+v.nodes.length,0)})
      }
      await inspect('opened')
      if(route.endsWith('/comments')){await page.getByRole('button',{name:'Responder',exact:true}).first().click();await page.getByLabel('Sua resposta').fill('Exemplo fictício de resposta');await inspect('reply-draft')}
      if(route.endsWith('/versions')){await page.getByRole('button',{name:'Restaurar',exact:true}).click();await page.getByRole('dialog').waitFor();await inspect('confirmation')}
      await t.ctx.close()
    }
    eq(writes.length,0);fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({scope:'local fictional author/admin, no mutations',results},null,2));console.log(JSON.stringify({views:results.length,violationViews:results.filter(r=>r.violations.length).length,overflow:results.filter(r=>r.layout.scroll>r.width+1).length,rules:[...new Set(results.flatMap(r=>r.violations.map(v=>v.id)))]}));return
  }
  if(process.env.NOVA_QA_LEGACY==='1'){
    for(const [path,marker] of paths){const t=await open(390,a,path);await ready(t,path,marker);await change(t,b);await sleep(650);eq(await marker(t,a).count(),1);await t.ctx.close()}return
  }
  for(const width of [320,390,1366]){
   for(const [path,marker] of paths){
    const t=await open(width,a,path);await ready(t,path,marker)
    if(path==='/dashboard'){await t.p.getByRole('button',{name:'Excluir',exact:true}).first().click();await t.p.getByRole('dialog').waitFor()}
    if(path.startsWith('/beta'))await t.p.getByLabel('Seu comentário').fill('Feedback privado Alfa QA')
    await change(t,b)
    if(path==='/write'||path==='/dashboard/works'){await marker(t,b).waitFor();eq(await marker(t,a).count(),0)}
    else if(path==='/dashboard'){await t.p.getByRole('heading',{name:'Olá, Autor Beta.'}).waitFor();eq(await t.p.getByRole('dialog').count(),0);eq(await marker(t,a).count(),0);await t.p.getByRole('button',{name:/Rascunhos/}).first().click();await marker(t,b).waitFor()}
    else if(path.startsWith('/works')){await t.p.getByRole('heading',{name:/Obra não encontrada|Somente o autor/}).waitFor();eq(await marker(t,a).count(),0)}
    else{await t.p.getByRole('button',{name:'Aceitar convite'}).waitFor();eq(await marker(t,a).count(),0);eq(await t.p.getByLabel('Seu comentário').count(),0)}
    await change(t,null)
    if(path==='/write')await t.p.waitForFunction(()=>!document.querySelector('.writer-home-v49'))
    else if(path==='/dashboard/works')await t.p.getByRole('heading',{name:'Entre para gerenciar o que você publicou.'}).waitFor()
    else if(path==='/dashboard')await t.p.getByRole('heading',{name:/Seu espaço para escrever/}).waitFor()
    else if(path.startsWith('/works'))await t.p.getByRole('heading',{name:'Entre para editar sua obra.'}).waitFor()
    else await t.p.getByRole('heading',{name:'Entre para abrir este convite.'}).waitFor()
    eq(await marker(t,a).count(),0);await t.ctx.close()
   }
  }
  eq(writes.length,0)
  delay=true;const start=reads.length,t=await open(390,a,'/write');for(let i=0;i<60&&!reads.slice(start).some(x=>x.actor===a&&x.type==='drafts');i++)await sleep(25);eq(reads.slice(start).some(x=>x.actor===a&&x.type==='drafts'),true);await change(t,b);await writer(t,b).waitFor();await sleep(1500);eq(await writer(t,a).count(),0);await t.ctx.close();delay=false
  const local={version:1,title:'Cópia do navegador QA',chapterTitle:'Exemplo privado QA',content:'<p>Texto sem conta QA</p>',updatedAt:new Date(0).toISOString()}
  const key='archive-nova:writer:draft:v1'
  const g=await open(390,a,'/write',{key,value:local});await writer(g,a).waitFor()
  await g.p.getByRole('button',{name:'+ Novo rascunho',exact:true}).click();await g.p.waitForURL('**/write/'+did);eq(writes.at(-1).body.initial_content_html,'<p></p>');eq(await g.p.evaluate(k=>JSON.parse(localStorage.getItem(k)).content,key),local.content);await g.ctx.close()
  const h=await open(390,a,'/write',{key,value:local});await writer(h,a).waitFor();await h.p.getByRole('button',{name:'Importar cópia local'}).click();await h.p.getByRole('dialog').waitFor();await h.p.getByRole('button',{name:'Importar para minha conta'}).click();await h.p.waitForURL('**/write/'+did);eq(writes.at(-1).body.initial_content_html,local.content);eq(await h.p.evaluate(k=>localStorage.getItem(k),key),null);await h.ctx.close()
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close();console.log('Author private surface assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
