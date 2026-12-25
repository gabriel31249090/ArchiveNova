/** Normal guest and signed-in library visits and a saved state change, isolated mock. */
const engine=require('./browser-engine.cjs')
const {spawn}=require('child_process'),{createServer}=require('http'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const root=path.resolve(__dirname,'../..'),db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',work='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const observe=process.argv.includes('--observe'),output=process.env.NOVA_QA_SCREENSHOTS
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-only'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let counts={},checks=0,origin='http://127.0.0.1:3109',state='FAVORITE'
const eq=(a,b)=>{if(!observe){assert.equal(a,b);checks++}}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,actor=req.headers.authorization?.includes(token)
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 const key=p.split('/').pop();counts[key]=(counts[key]||0)+1
 let chunks=[];for await(const c of req)chunks.push(c);let arg={};try{arg=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=x=>res.end(JSON.stringify(x))
 if(p.endsWith('/auth/v1/user'))return actor?send(user):(res.statusCode=401,send({message:'No account'}))
 if(p.endsWith('/my_library')){await new Promise(r=>setTimeout(r,500));return send({entries:[{id:work,creator_id:owner,title:'História fictícia QA',author_username:'autorqa',author_display_name:'Autor QA',summary:'Amostra local',rating:'GENERAL',visibility:'PUBLIC',status:'ONGOING',library_state:state,progress:30,word_count:1000,chapter_count:2,fandoms:[],tags:[]}],history:[],shelves:[]})}
 if(p.endsWith('/set_library_state')){state=arg.next_state;return send(null)}
 if(p.endsWith('/profiles'))return send({id:owner,username:'qa_reader',display_name:'Leitor QA',role:'USER',status:'ACTIVE'})
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send({})
 return send([])
})
;(async()=>{
 let browser,fixture,app
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3109);origin=fixture.origin;browser=await engine.launch()
  const results=[];if(output)fs.mkdirSync(output,{recursive:true})
  for(const width of [390,1366])for(const theme of ['light','dark'])for(const signed of [false,true]){
   counts={};state='FAVORITE';const ctx=await browser.newContext({viewport:{width,height:844},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block',...fixture.context})
   await engine.isolateMockNetwork(ctx);if(signed)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.addInitScript(t=>localStorage.setItem('archiveNovaTheme',t),theme)
   await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db))
   const p=await ctx.newPage();await p.goto(origin+'/library');await p.getByRole('heading',{name:signed?'Suas histórias, do seu jeito.':'Sua biblioteca mora na sua conta.'}).waitFor();await p.waitForTimeout(500)
   const initial={settings:counts.platform_public_settings||0,auth:counts.user||0,profile:counts.profiles||0,library:counts.my_library||0}
   eq(initial.settings,1);eq(initial.library,signed?1:0);eq(await p.locator('.nova-header').count(),1);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(output)await p.screenshot({path:path.join(output,theme+'-'+width+'-'+(signed?'account':'guest')+'-initial.png')})
   let after=null
   if(signed){
    await p.locator('.library-catalog-drawer summary').click()
    await p.evaluate(()=>window.__qaLibraryHeader=document.querySelector('.nova-header'))
    await p.getByLabel('Estado na biblioteca').selectOption('READING')
    await p.getByRole('heading',{name:'Suas histórias, do seu jeito.'}).waitFor()
    await p.waitForFunction(()=>document.querySelector('.library-card-top')&&document.querySelector('select[aria-label="Estado na biblioteca"]')?.value==='READING')
    await p.waitForTimeout(500)
    after={settings:counts.platform_public_settings||0,auth:counts.user||0,profile:counts.profiles||0,library:counts.my_library||0,writes:counts.set_library_state||0,headerSame:await p.evaluate(()=>window.__qaLibraryHeader===document.querySelector('.nova-header'))}
    eq(after.settings,initial.settings);eq(after.profile,initial.profile);eq(after.writes,1);eq(after.library,2);eq(after.headerSame,true)
    if(output)await p.screenshot({path:path.join(output,theme+'-'+width+'-account-after.png')})
   }
   results.push({engine:engine.name,width,theme,signed,initial,after});await ctx.close()
  }
  if(output)fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({checks,results},null,2))
  console.log(JSON.stringify({checks,results},null,2))
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
