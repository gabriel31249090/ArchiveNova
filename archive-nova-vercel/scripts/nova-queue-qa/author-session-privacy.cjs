/** Fictional local author accounts; no real author or manuscript data. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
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
let delay=false,writeDelay=false,reads=[],writes=[],checks=0
const eq=(x,y)=>{assert.deepEqual(x,y);checks++},sleep=ms=>new Promise(r=>setTimeout(r,ms))
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/profiles'))return actor?send(200,{id:actor,username:'qa_'+who(actor).toLowerCase(),display_name:'Autor '+who(actor),role:'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/my_writer_drafts')){reads.push({actor,type:'drafts'});if(delay&&actor===a)await sleep(1300);return actor?send(200,[draft(actor)]):send(403,{})}
 if(p.endsWith('/creator_dashboard'))return actor?send(200,{totals:{works:1,drafts:1},works:[work(actor)],top_works:[work(actor)],recent_comments:[]}):send(403,{})
 if(p.endsWith('/public_work_cards')){
   const id=url.searchParams.get('id');reads.push({actor,type:'works'})
   if(!actor||id&&id!=='eq.'+work(actor).id)return send(200,[])
   return send(200,[work(actor)])
 }
 if(p.endsWith('/chapters')){reads.push({actor,type:'chapters'});return actor?send(200,[chapter(actor)]):send(403,{})}
 if(p.endsWith('/writer_beta_preview')){reads.push({actor,type:'beta'});return actor===a?send(200,{draft_id:did,title:'Leitura beta privada Alfa QA',invite_id:cid,chapters:[{id:cid,title:'Capítulo beta QA',position:1,content_html:'<p>Segredo beta Alfa QA</p>',word_count:10}]}):send(403,{message:'INVITE_NOT_CLAIMED'})}
 if(/create_writer_draft$|rename_writer_draft$|delete_writer_draft$|duplicate_writer_draft$|writer_beta_claim$|writer_claim_beta_invite$|writer_beta_leave_feedback$|update_work$/.test(p)){
   writes.push({actor,p,body});if(writeDelay)await sleep(1200)
   return p.endsWith('/create_writer_draft')?send(200,{id:did}):send(200,null)
 }
 if(p.endsWith('/get_writer_draft'))return actor?send(200,{...draft(actor),chapters:[{id:cid,title:'Capítulo QA',content_html:'<p>Texto na nuvem QA</p>',revision:1,position:1,word_count:5,updated_at:date}]}):send(403,{})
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
  async function open(width=390,id=a,path="/write",seed=null){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());if(seed)await ctx.addInitScript(({key,value})=>{if(!sessionStorage.getItem('qaSeed')){localStorage.setItem(key,JSON.stringify(value));sessionStorage.setItem('qaSeed','1')}},seed);const p=await ctx.newPage();await p.goto(origin+path);return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const writer=(t,id)=>t.p.getByRole('heading',{name:'Rascunho privado '+who(id)+' QA',exact:true})
  const studio=(t,id)=>t.p.getByText('Rascunho privado '+who(id)+' QA',{exact:true}).first()
  const works=(t,id)=>t.p.getByRole('heading',{name:'Obra privada '+who(id)+' QA',exact:true})
  const manage=t=>t.p.getByLabel('Título',{exact:true})
  const beta=t=>t.p.getByText('Segredo beta Alfa QA',{exact:true})
  const paths=[['/write',writer],['/dashboard/works',works],['/dashboard',studio],['/works/'+widA+'/manage',manage],['/beta/'+invite,beta]]
  async function ready(t,path,marker,id=a){if(path==='/dashboard'){await t.p.getByRole('button',{name:/Rascunhos/}).first().click()}await marker(t,id).waitFor()}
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
 }finally{await browser?.close();app?.kill();stub.close();console.log('Author private surface assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
