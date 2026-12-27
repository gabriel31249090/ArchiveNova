/** Fictional local notification accounts; no real notification data. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const work='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',ch1='cccccccc-cccc-4ccc-accc-cccccccccccc',ch2='dddddddd-dddd-4ddd-addd-dddddddddddd'
const chapter=(id,n)=>({id,work_id:work,chapter_number:n,title:'QA capítulo '+n,content:'<p>Trecho privado Alfa QA '+n+'</p>',status:'PUBLISHED',word_count:5})
const detail={work:{id:work,creator_id:a,title:'Obra privada Alfa QA',summary:'Amostra privada',visibility:'PRIVATE',status:'ONGOING',rating:'GENERAL',allow_comments:true,author_username:'alfa',author_display_name:'Alfa',chapter_count:2},chapters:[chapter(ch1,1),chapter(ch2,2)]}
let oldDelay=false,commentDelay=false,shared=false,bookmarkDelay=false,reads=[],commentReads=[],writes=[],checks=0
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c)
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/get_work_detail')){reads.push(actor);if(oldDelay&&actor===a)await new Promise(r=>setTimeout(r,1400));return actor===a?send(200,detail):shared?send(200,{...detail,work:{...detail.work,visibility:'UNLISTED',title:'Obra não listada QA',bookmarked:false},chapters:[{...chapter(ch1,1),content:'<p>Trecho público QA</p>'},{...chapter(ch2,2),status:'DRAFT',content:'<p>Rascunho não publicado QA</p>'}]}):send(403,{message:'No access'})}
 if(p.endsWith('/toggle_bookmark')){writes.push(actor);if(bookmarkDelay)await new Promise(r=>setTimeout(r,1100));return send(200,true)}
 if(p.endsWith('/comments')){const first=url.searchParams.get('chapter_id')==='eq.'+ch1;commentReads.push(first);if(first&&commentDelay)await new Promise(r=>setTimeout(r,1200));return actor===a?send(200,[{id:first?ch1:ch2,chapter_id:first?ch1:ch2,user_id:a,body:first?'Comentário um QA':'Comentário dois QA',status:'VISIBLE',created_at:new Date(0).toISOString(),profile:{username:'alfa',display_name:'Alfa'}}]):send(403,[])}
 if(p.endsWith('/profiles'))return actor?send(200,{id:actor,username:'qa_viewer',display_name:'QA Viewer',role:'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser,tls
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  const engine=process.env.NOVA_QA_READER_LARGE==='1'?require('./browser-engine.cjs'):null
  if(engine)tls=await engine.fixture(3109)
  browser=engine?await engine.launch():await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(width=390,id=a,theme=null){const ctx=await browser.newContext({...(tls?.context||{}),viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme||'light'});if(engine)await engine.isolateMockNetwork(ctx);if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:tls?.origin||origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>engine?engine.routeLocalFixture(r,tls,db):[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());if(process.env.NOVA_QA_READER_LARGE!=='1'&&process.env.NOVA_QA_AUTH_VISUAL!=='1')await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'));if(theme)await ctx.addInitScript(theme=>localStorage.setItem('archiveNovaTheme',theme),theme);const p=await ctx.newPage();await p.goto((tls?.origin||origin)+'/works/'+work);return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const title=t=>t.p.getByRole('heading',{name:'Obra privada Alfa QA',exact:true})
  const denied=t=>t.p.getByRole('heading',{name:/Esta obra não existe|Esta obra não está disponível/})
  if(process.env.NOVA_QA_READER_LARGE==='1'){detail.chapters[0].content='<p>Uma página fictícia com texto normal e a palavra inventada constelacaointergalacticabibliotecariaextradimensional.</p><p><a href="https://example.invalid/" title="Referência fictícia">ReferenciaLiterariaDaBibliotecaDasConstelacoesMaisDistantes</a></p><p>Fim do exemplo de leitura.</p>';await require('./reader-large-text.cjs').runReaderLargeText((w,t)=>open(w,a,t),t=>title(t).waitFor());eq(writes.length,0);return}
  if(process.env.NOVA_QA_AUTH_VISUAL==='1'){await require('./authenticated-visual.cjs').runAuthenticatedVisual('reader-session-privacy',[{name:'reader',open:(w,t)=>open(w,a,t),ready:t=>title(t).waitFor(),extra:[['comment-draft',async t=>{await t.p.locator('textarea[name=comment]').fill('Rascunho privado e fictício QA')}]]}],{check:()=>{eq(writes.length,0)}});return}
  if(process.env.NOVA_QA_LEGACY==='1'){const t=await open();await title(t).waitFor();await change(t,b);await t.p.waitForTimeout(800);eq(await title(t).count(),1);await t.ctx.close();return}
  for(const w of [320,390,1366]){
   const t=await open(w);await title(t).waitFor();await t.p.locator('textarea[name=comment]').fill('Rascunho privado QA')
   await change(t,b);await denied(t).waitFor();eq(await title(t).count(),0);eq(await t.p.getByText('Trecho privado Alfa QA 1').count(),0);eq(await t.p.locator('textarea[name=comment]').count(),0)
   await change(t,a);await title(t).waitFor();eq(await t.p.locator('textarea[name=comment]').inputValue(),'')
   await change(t,null);await denied(t).waitFor();eq(await title(t).count(),0);eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await t.ctx.close()
  }
  oldDelay=true;const start=reads.length,d=await open();for(let i=0;i<60&&!reads.slice(start).includes(a);i++)await new Promise(r=>setTimeout(r,25));eq(reads.slice(start).includes(a),true);await change(d,b);await denied(d).waitFor();await d.p.waitForTimeout(1600);eq(await title(d).count(),0);await d.ctx.close();oldDelay=false
  commentDelay=true;const t=await open();await title(t).waitFor();await t.p.locator('.public-chapter-sidebar nav button').nth(1).evaluate(el=>el.click());await t.p.getByText('Comentário dois QA',{exact:true}).waitFor();await t.p.waitForTimeout(1400);eq(await t.p.getByText('Comentário um QA',{exact:true}).count(),0);eq(await t.p.getByText('Comentário dois QA',{exact:true}).count(),1);await t.ctx.close()
  shared=true;bookmarkDelay=true;const bm=await open();await title(bm).waitFor();await bm.p.locator('.reader-social-primary.bookmark').click();for(let i=0;i<60&&writes.length===0;i++)await new Promise(r=>setTimeout(r,25));eq(writes.join(','),a);await change(bm,b);await bm.p.getByRole('heading',{name:'Obra não listada QA'}).waitFor();await bm.p.waitForTimeout(1300);eq(await bm.p.locator('.reader-social-primary.bookmark').getAttribute('aria-pressed'),'false');eq(await bm.p.getByText('Obra salva na biblioteca.',{exact:true}).count(),0);await change(bm,null);await bm.p.getByRole('link',{name:'Entrar para comentar'}).waitFor();await bm.p.getByText('Trecho público QA',{exact:true}).waitFor();eq(await bm.p.getByText('Trecho público QA',{exact:true}).count(),1);eq(await bm.p.getByText('QA capítulo 2',{exact:true}).count(),0);eq(await bm.p.getByRole('button',{name:'Salvar offline'}).count(),0);await bm.ctx.close()
 }finally{await browser?.close();await tls?.close();app?.kill();stub.close();console.log('Reader viewer lifecycle assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
