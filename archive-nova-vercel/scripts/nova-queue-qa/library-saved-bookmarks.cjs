/** Normal library flows using only a local synthetic HTTP backend. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const ids=['bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb','cccccccc-cccc-4ccc-accc-cccccccccccc','dddddddd-dddd-4ddd-addd-dddddddddddd']
const user={id:a,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:a,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user})).toString('base64url')
const card=(i)=>({id:ids[i],creator_id:a,title:['Apenas salva QA','Salva e favorita QA','Apenas lendo QA'][i],summary:'Amostra fictícia',visibility:'PUBLIC',status:'ONGOING',rating:'GENERAL',chapter_count:1,word_count:100,author_username:'qa_autor',author_display_name:'QA',progress:0})
let entries,bookmarks,reads,writes,checks=0
const reset=()=>{entries=[{...card(1),library_state:'FAVORITE'},{...card(2),library_state:'READING'}];bookmarks=[card(0),card(1)];reads=0;writes=[]}
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,ok=req.headers.authorization==='Bearer '+token
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,DELETE,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return ok?send(200,user):send(401,{message:'No test account'})
 if(p.endsWith('/my_library')){reads++;return ok?send(200,{entries,bookmarks,history:[],shelves:[]}):send(403,{})}
 if(p.endsWith('/set_library_state')&&ok){writes.push({method:'state',body});const item=entries.find(x=>x.id===body.target_work)??bookmarks.find(x=>x.id===body.target_work);if(!item)return send(400,{});entries=[...entries.filter(x=>x.id!==item.id),{...item,library_state:body.next_state}];return send(200,null)}
 if(p.endsWith('/remove_from_library')&&ok){writes.push({method:'list',body});entries=entries.filter(x=>x.id!==body.target_work);return send(200,null)}
 if(p.endsWith('/bookmarks')&&req.method==='DELETE'&&ok){const work=url.searchParams.get('work_id');writes.push({method:'bookmark',user:url.searchParams.get('user_id'),work});if(url.searchParams.get('user_id')!=='eq.'+a)return send(403,{});bookmarks=bookmarks.filter(x=>'eq.'+x.id!==work);return send(200,[])}
 if(p.endsWith('/profiles'))return ok?send(200,{id:a,username:'qa_viewer',display_name:'QA Viewer',role:'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser;try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',args:['--no-sandbox']})
  for(const width of [320,390,1366]){
   reset()
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const p=await ctx.newPage();await p.goto(origin+'/library')
   await p.getByRole('heading',{name:'Sua estante'}).waitFor()
   const count=async()=>p.locator('.library-catalog-drawer summary small').textContent()
   eq((await count()).includes('3 obras'),true);eq(reads,1)
   const nav=p.getByRole('navigation',{name:'Filtrar biblioteca'})
   await nav.getByRole('button',{name:'Salvas',exact:true}).click()
   eq((await count()).includes('2 obras'),true)
   const drawer=p.locator('.library-catalog-drawer')
   await drawer.locator('summary').click()
   const saved=drawer.locator('article').filter({hasText:'Apenas salva QA'})
   const overlap=drawer.locator('article').filter({hasText:'Salva e favorita QA'})
   eq(await saved.getByLabel('Estado na biblioteca').inputValue(),'')
   eq(await overlap.getByLabel('Estado na biblioteca').inputValue(),'FAVORITE')
   await Promise.all([p.waitForResponse(r=>r.url().endsWith('/my_library')&&r.ok()),saved.getByLabel('Estado na biblioteca').selectOption('TO_READ')])
   await p.getByRole('heading',{name:'Obras salvas'}).waitFor()
   eq(entries.find(x=>x.id===ids[0]).library_state,'TO_READ')
   if(!await drawer.evaluate(el=>el.open))await drawer.locator('summary').click()
   await Promise.all([p.waitForResponse(r=>r.url().endsWith('/my_library')&&r.ok()),overlap.getByRole('button',{name:'Remover dos salvos'}).click()])
   await p.getByRole('heading',{name:'Obras salvas'}).waitFor()
   eq(bookmarks.length,1);eq(entries.find(x=>x.id===ids[1]).library_state,'FAVORITE')
   eq(writes.at(-1),{method:'bookmark',user:'eq.'+a,work:'eq.'+ids[1]})
   await nav.getByRole('button',{name:'Todas',exact:true}).click()
   eq((await count()).includes('3 obras'),true)
   await nav.getByRole('button',{name:'Favoritas',exact:true}).click()
   eq((await count()).includes('1 obra'),true)
   await nav.getByRole('button',{name:'Salvas',exact:true}).click()
   if(!await drawer.evaluate(el=>el.open))await drawer.locator('summary').click()
   await Promise.all([p.waitForResponse(r=>r.url().endsWith('/my_library')&&r.ok()),saved.getByRole('button',{name:'Retirar da lista'}).click()])
   await p.getByRole('heading',{name:'Obras salvas'}).waitFor()
   eq(entries.some(x=>x.id===ids[0]),false);eq(bookmarks.length,1)
   eq((await count()).includes('1 obra'),true);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_PRINTS)await p.screenshot({path:process.env.NOVA_QA_PRINTS+'/saved-'+width+'.png',fullPage:true})
   await ctx.close()
  }
 }finally{await browser?.close();app?.kill();stub.close();console.log('Saved library browser checks:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
