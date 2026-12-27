/** Fictional local notification accounts; no real notification data. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const group='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',work='cccccccc-cccc-4ccc-accc-cccccccccccc'
const who=id=>id===a?'Alfa':'Beta'
const card=id=>({id:work,creator_id:id,title:'Obra privada '+who(id)+' QA',summary:'Amostra',visibility:'PRIVATE',status:'ONGOING',rating:'GENERAL',chapter_count:1,word_count:100,author_username:'autor_'+who(id).toLowerCase(),author_display_name:who(id),library_state:'FAVORITE',progress:40})
const shelf=id=>({id:group,name:'Estante privada '+who(id)+' QA',visibility:'PRIVATE',count:1})
let delay=false,mutationDelay=false,authDelay=false,authReads=[],reads=[],writes=[],checks=0
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user')){authReads.push(actor);if(authDelay&&actor===a)await new Promise(r=>setTimeout(r,1100));return actor?send(200,user(actor)):send(401,{message:'No test account'})}
 if(p.endsWith('/my_library')){reads.push(actor);if(delay&&actor===a)await new Promise(r=>setTimeout(r,1300));return actor?send(200,{entries:[card(actor)],history:[card(actor)],shelves:[shelf(actor)]}):send(403,{})}
 if(p.endsWith('/my_series_and_collections'))return actor?send(200,{series:[{id:group,title:'Série privada '+who(actor)+' QA',visibility:'PRIVATE',count:1}],collections:[]}):send(403,{})
 if(p.endsWith('/public_work_cards'))return send(200,actor?[card(actor)]:[])
 if(['/get_series','/get_collection','/get_shelf'].some(path=>p.endsWith(path))){const kind=p.split('/').pop().replace('get_','');const name=kind==='series'?'Série':kind==='collection'?'Coleção':'Estante';return actor===a?send(200,{[kind]:{id:group,owner_id:a,title:name+' privada Alfa QA',visibility:'PRIVATE'},works:[card(a)]}):send(403,{})}
 if(p.endsWith('/set_library_state')||p.endsWith('/create_series')||p.endsWith('/update_series_info')||p.endsWith('/delete_series')){writes.push({actor,p,body});if(mutationDelay)await new Promise(r=>setTimeout(r,1200));return send(200,null)}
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
  async function open(width=390,id=a,path="/library",theme=null,appearance=null){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme||'light'});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());await ctx.addInitScript(({theme,appearance})=>{localStorage.setItem('archive-nova:ui-locale:v1','pt-BR');if(theme)localStorage.setItem('archiveNovaTheme',theme);if(appearance)localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({...appearance,background:'default'}))},{theme,appearance});const p=await ctx.newPage();await p.goto(origin+path);return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const lib=(t,id)=>t.p.locator('.library-shelves').getByText('Estante privada '+who(id)+' QA',{exact:true})
  const studio=(t,id)=>t.p.getByText('Série privada '+who(id)+' QA',{exact:true}).first()
  const groupPath='/dashboard/library/series/'+group
  if(process.env.NOVA_QA_LIBRARY_DEPTH==='1'){await require('./library-profile-depth.cjs').runDepth('library',v=>open(v.width,a,'/library',v.theme,v),t=>lib(t,a).waitFor());eq(writes.length,0);return}
  if(process.env.NOVA_QA_AUTH_VISUAL==='1'){await require('./authenticated-visual.cjs').runAuthenticatedVisual('library-session-privacy',[
{name:'library',open:(w,t)=>open(w,a,'/library',t),ready:t=>lib(t,a).waitFor(),extra:[['catalog',async t=>{await t.p.locator('.library-catalog-drawer summary').click()}]]},
{name:'library-studio',open:(w,t)=>open(w,a,'/dashboard/library',t),ready:t=>studio(t,a).waitFor()},
...['series','collections','shelves'].map((kind,i)=>({name:'library-'+kind,open:(w,t)=>open(w,a,'/dashboard/library/'+kind+'/'+group,t),ready:t=>t.p.getByRole('heading',{name:['Série','Coleção','Estante'][i]+' privada Alfa QA'}).waitFor()}))
],{check:()=>{eq(writes.length,0)}});return}
  if(process.env.NOVA_QA_LEGACY==='1'){
   const t=await open();await lib(t,a).waitFor();await change(t,b);await t.p.waitForTimeout(700);eq(await lib(t,a).count(),1);await t.ctx.close()
   const s=await open(390,a,'/dashboard/library');await studio(s,a).waitFor();await s.p.locator('input[name=name]').first().fill('Rascunho Alfa');await change(s,b);await s.p.waitForTimeout(700);eq(await studio(s,a).count(),1);eq(await s.p.locator('input[name=name]').first().inputValue(),'Rascunho Alfa');await s.ctx.close()
   const g=await open(390,a,groupPath);await g.p.getByRole('heading',{name:'Série privada Alfa QA'}).waitFor();await change(g,b);await g.p.waitForTimeout(700);eq(await g.p.getByRole('button',{name:'Salvar alterações'}).count(),1);await g.ctx.close();return
  }
  for(const width of [320,390,1366]){
    const t=await open(width);await lib(t,a).waitFor();await t.p.locator('.library-catalog-drawer summary').click();await t.p.getByRole('button',{name:'Histórico'}).click();await change(t,b);await lib(t,b).waitFor();eq(await lib(t,a).count(),0);eq(await t.p.getByRole('button',{name:'Todas'}).getAttribute('class'),'active');eq(await t.p.getByText('Obra privada Alfa QA',{exact:true}).count(),0);await change(t,null);await t.p.getByRole('heading',{name:'Sua biblioteca mora na sua conta.'}).waitFor();eq(await t.p.locator('.library-shelves').count(),0);eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await t.ctx.close()
    const s=await open(width,a,'/dashboard/library');await studio(s,a).waitFor();await s.p.locator('input[name=name]').first().fill('Rascunho Alfa');await change(s,b);await studio(s,b).waitFor();eq(await studio(s,a).count(),0);eq(await s.p.locator('input[name=name]').first().inputValue(),'');await change(s,null);await s.p.getByRole('heading',{name:'Entre para organizar sua biblioteca.'}).waitFor();eq(await s.p.locator('input[name=name]').count(),0);await s.ctx.close()
    const g=await open(width,a,groupPath);await g.p.getByRole('heading',{name:'Série privada Alfa QA'}).waitFor();await g.p.getByLabel('Nome').fill('Rascunho Alfa');await g.p.getByRole('button',{name:'Excluir série'}).click();await g.p.getByRole('dialog').waitFor();await change(g,b);await g.p.getByRole('heading',{name:'Não foi possível abrir este item.'}).waitFor();eq(await g.p.getByRole('button',{name:'Salvar alterações'}).count(),0);eq(await g.p.getByRole('dialog').count(),0);await change(g,a);await g.p.getByRole('heading',{name:'Série privada Alfa QA'}).waitFor();eq(await g.p.getByLabel('Nome').inputValue(),'Série privada Alfa QA');await g.ctx.close()
  }
  for(const [kind,name] of [['collections','Coleção'],['shelves','Estante']]){const g=await open(390,a,'/dashboard/library/'+kind+'/'+group);await g.p.getByRole('heading',{name:name+' privada Alfa QA'}).waitFor();await change(g,b);await g.p.getByRole('heading',{name:'Não foi possível abrir este item.'}).waitFor();eq(await g.p.getByRole('button',{name:'Salvar alterações'}).count(),0);await change(g,null);await g.p.getByRole('heading',{name:'Entre para gerenciar este item.'}).waitFor();eq(await g.p.locator('.group-manager-form').count(),0);await g.ctx.close()}
  eq(writes.length,0)
  delay=true;const n=reads.length,t=await open();for(let i=0;i<60&&!reads.slice(n).includes(a);i++)await new Promise(r=>setTimeout(r,25));eq(reads.slice(n).includes(a),true);await change(t,b);await lib(t,b).waitFor();await t.p.waitForTimeout(1500);eq(await lib(t,a).count(),0);await t.ctx.close();delay=false
  mutationDelay=true;const s=await open(390,a,'/dashboard/library');await studio(s,a).waitFor();await s.p.locator('input[name=name]').first().fill('Nova série Alfa QA');await s.p.getByRole('button',{name:'Criar',exact:true}).first().click();for(let i=0;i<60&&writes.length===0;i++)await new Promise(r=>setTimeout(r,25));eq(writes[0]?.actor,a);await change(s,b);await studio(s,b).waitFor();await s.p.locator('input[name=name]').first().fill('Rascunho Beta');await s.p.waitForTimeout(1400);eq(await s.p.locator('input[name=name]').first().inputValue(),'Rascunho Beta');eq(await s.p.getByText('Criado com sucesso.').count(),0);await s.ctx.close()
  mutationDelay=false;const c=await open(390,a,'/dashboard/library');await studio(c,a).waitFor();await c.p.locator('input[name=name]').first().fill('Não enviar QA');const before=writes.length,start=authReads.length;authDelay=true;await c.p.getByRole('button',{name:'Criar',exact:true}).first().click();for(let i=0;i<60&&authReads.length===start;i++)await new Promise(r=>setTimeout(r,25));eq(authReads.slice(start).includes(a),true);await change(c,b);await studio(c,b).waitFor();await c.p.waitForTimeout(1300);eq(writes.length,before);await c.ctx.close();authDelay=false
 }finally{await browser?.close();app?.kill();stub.close();console.log('Library viewer lifecycle assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
