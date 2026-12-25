/** Fictional local notification accounts; no real notification data. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const work='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',creator='cccccccc-cccc-4ccc-accc-cccccccccccc',chapter='dddddddd-dddd-4ddd-addd-dddddddddddd'
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0')
const book=(n,title,extra={})=>({id:id(n),creator_id:creator,title,summary:'Uma aventura literária, amostra de QA.',author_username:'nova_qa',author_display_name:'Nova QA',visibility:'PUBLIC',status:'ONGOING',rating:n%2?'GENERAL':'TEEN',word_count:10000+n*32000,chapter_count:n*3,published_at:'2026-01-01',...extra})
const detail={work:{...book(1,'A biblioteca entre estrelas',{id:work}),allow_comments:true},chapters:[{id:chapter,work_id:work,chapter_number:1,title:'Capítulo amostra QA',content:'<p>Uma história fictícia para os testes de leitura.</p>',status:'PUBLISHED',word_count:20}]}
let mode='normal',privateMode=false,related=[],checks=0
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const delay=ms=>new Promise(r=>setTimeout(r,ms))
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c)
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/get_work_detail'))return send(200,privateMode?{...detail,work:{...detail.work,visibility:'PRIVATE'}}:detail)
 if(p.endsWith('/get_reader_preferences'))return send(200,{theme:'DARK',font_size:19,font:'SERIF',line_height:1.8,width:760,focus:false})
 if(p.endsWith('/public_work_cards')&&url.searchParams.get('creator_id')==='eq.'+creator){
  related.push({actor,query:Object.fromEntries(url.searchParams)});const m=mode
  if(m==='error')return send(503,{message:'Fixture unavailable'})
  if(m==='slow')await delay(1400)
  if(m==='empty')return send(200,[])
  return send(200,[book(1,'Cartas para a Aurora'),book(2,'O Jardim da Meia-noite'),book(3,'Pequenos Planetas'),book(4,'Atlas dos Sonhos'),book(5,'NÃO LISTADA QA',{visibility:'UNLISTED'}),book(6,'PRIVADA QA',{visibility:'PRIVATE'}),book(7,'RASCUNHO QA',{status:'DRAFT'}),book(8,'OUTRO AUTOR QA',{creator_id:b}),book(9,'SEM PUBLICAÇÃO QA',{published_at:null}),book(10,'OBRA ATUAL QA',{id:work}),book(1,'Cartas para a Aurora')])
 }
 if(p.endsWith('/profiles'))return actor?send(200,{id:actor,username:'qa_viewer',display_name:'QA Viewer',role:'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(width=390,id=a){const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:'reduce'});await ctx.addInitScript(theme=>localStorage.setItem('archiveNovaTheme',theme),width===390?'dark':'light');if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());const p=await ctx.newPage();await p.goto(origin+'/works/'+work);return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const title=t=>t.p.getByRole('heading',{name:'A biblioteca entre estrelas',exact:true})
  const toggle=t=>t.p.locator('.nova-reader-related-toggle')
  const panel=t=>t.p.locator('.nova-reader-related')
  const waitShelf=t=>panel(t).locator('.nova-bookshelf').waitFor()
  const photo=async(t,name)=>{if(process.env.NOVA_QA_SCREENSHOTS){require('node:fs').mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await panel(t).evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));await t.p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/'+name+'.png'})}}
  if(process.env.NOVA_QA_FLAG_OFF==='1'){const t=await open(390,null);await title(t).waitFor();eq(await toggle(t).count(),0);eq(related.length,0);await t.ctx.close();return}
  for(const w of [320,390,1366]){
   const t=await open(w,null);await title(t).waitFor();await toggle(t).waitFor();const start=related.length;eq(await toggle(t).getAttribute('aria-expanded'),'false');await t.p.waitForTimeout(200);eq(related.length,start)
   await toggle(t).click();await waitShelf(t);eq(related.length,start+1);const q=related.at(-1).query;eq(q.visibility,'eq.PUBLIC');eq(q.status,'neq.DRAFT');eq(q.published_at,'not.is.null');eq(q.id,'neq.'+work);eq(q.limit,'8');eq(related.at(-1).actor,null);eq(await panel(t).locator('.nova-shelf-link').count(),4)
   for(const forbidden of ['NÃO LISTADA QA','PRIVADA QA','RASCUNHO QA','OUTRO AUTOR QA','SEM PUBLICAÇÃO QA','OBRA ATUAL QA'])eq(await panel(t).getByText(forbidden,{exact:true}).count(),0)
   eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await panel(t).evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));eq(await t.p.evaluate(()=>document.querySelector('.public-reader-controls').getBoundingClientRect().bottom<=document.querySelector('.nova-reader-related').getBoundingClientRect().top),true)
   await panel(t).locator('.nova-shelf-link').first().focus();await panel(t).getByRole('link',{name:'Abrir obra'}).waitFor();eq(await panel(t).getByRole('link',{name:'Abrir obra'}).getAttribute('href'),'/works/'+id(1))
   await panel(t).getByRole('button',{name:'Ver contracapa'}).click();eq(await panel(t).locator('.nova-shelf-preview-stand').getAttribute('data-inspect-angle'),'180');for(const angle of [0,90,180,270]){await panel(t).getByRole('slider',{name:'Girar livro em 360 graus'}).fill(String(angle));await t.p.waitForTimeout(80);eq(await panel(t).evaluate(el=>Math.max(...Array.from(el.querySelectorAll('.nova-shelf-preview-model,.nova-shelf-preview-model .nova-shelf-cover,.nova-shelf-preview-model .nova-shelf-back')).map(x=>x.getBoundingClientRect().bottom))<=el.querySelector('.nova-inspect-range').getBoundingClientRect().top-4),true)}await panel(t).getByRole('slider',{name:'Girar livro em 360 graus'}).fill('180')
   if(w!==320){await panel(t).getByRole('button',{name:'Mostrar capa'}).click();await photo(t,'related-shelf-'+w);if(w===390&&process.env.NOVA_QA_SCREENSHOTS){await panel(t).locator('.nova-shelf-preview').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));await t.p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/related-preview-390.png'})}}
   await t.p.addScriptTag({content:require('axe-core').source});const violations=await t.p.evaluate(async()=>await axe.run('.nova-reader-related',{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']}));assert.equal(violations.violations.length,0,JSON.stringify(violations.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,html:n.html,failure:n.failureSummary,any:n.any}))}))));checks++
   await panel(t).getByRole('button',{name:'Lista',exact:true}).click();eq(await panel(t).locator('.nova-reader-related-list li').count(),4);eq(await panel(t).locator('.nova-bookshelf').count(),0);eq(related.length,start+1);if(w===390)await photo(t,'related-list-390')
   await toggle(t).click();eq(await panel(t).locator('.nova-reader-related-list').count(),0);eq(await toggle(t).getAttribute('aria-expanded'),'false')
   await t.p.getByRole('button',{name:'Preferências de leitura',exact:true}).click();await t.p.getByRole('checkbox',{name:'Modo foco',exact:true}).check();eq(await toggle(t).count(),0);eq(related.length,start+1)
   await t.ctx.close()
  }
  const error=await open(390,null);await title(error).waitFor();mode='error';await toggle(error).click();await panel(error).getByText('Não foi possível carregar as obras agora.').waitFor();mode='empty';await panel(error).getByRole('button',{name:'Tentar novamente'}).click();await panel(error).getByText('Nenhuma outra obra pública disponível.').waitFor();eq(await panel(error).getByRole('link',{name:'Ver perfil do autor'}).count(),1);await error.ctx.close()
  mode='slow';const t=await open(390,a);await title(t).waitFor();const start=related.length;await toggle(t).click();for(let i=0;i<60&&related.length===start;i++)await delay(25);eq(related.at(-1).actor,a);await change(t,b);await title(t).waitFor();await t.p.waitForTimeout(1600);eq(await toggle(t).getAttribute('aria-expanded'),'false');eq(await panel(t).locator('.nova-shelf-link').count(),0);eq(related.length,start+1);await t.ctx.close()
  mode='normal';privateMode=true;const priv=await open(390,a);await title(priv).waitFor();eq(await toggle(priv).count(),0);await priv.ctx.close()
 }finally{await browser?.close();app?.kill();stub.close();console.log('Reader related works assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
