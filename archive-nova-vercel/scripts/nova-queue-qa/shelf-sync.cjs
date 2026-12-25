/** Local compiled UI with fictitious profiles and PostgREST responses. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..'),{mkdirSync}=require('node:fs')
const axe=require('axe-core')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const ownerToken=tok(owner),otherToken=tok(other)
const cookie=id=>'base64-'+Buffer.from(JSON.stringify({access_token:id===owner?ownerToken:otherToken,refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})).toString('base64url')
const titles=['Cartas ao céu','O jardim de vidro','Notas de uma viagem']
const books=titles.map((title,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),creator_id:owner,title,author_username:'autorqa',author_display_name:'Autor QA',summary:'Fictícia',rating:'GENERAL',status:'COMPLETE',visibility:'PUBLIC',fandoms:[],tags:[],word_count:800*(i+1),chapter_count:i+1,library_state:'FAVORITE',progress:0,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),kudos_count:0,hits_count:0,bookmarks_count:0,comments_count:0}))
let checks=0,mode='normal',saves=0,gets=0,foreignLibraryReads=0;const orders={profile:{revision:0,ids:[]},library:{revision:0,ids:[]}}
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,auth=req.headers.authorization||'',actor=auth.includes(ownerToken)?owner:auth.includes(otherToken)?other:null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const data=[];for await(const c of req)data.push(c);let b;try{b=JSON.parse(Buffer.concat(data))}catch{b={}}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/my_library'))return send(200,{entries:books,history:[],shelves:[]})
 if(p.endsWith('/get_public_profile'))return send(200,{profile:{id:owner,username:'autorqa',display_name:'Autor QA',created_at:new Date(0).toISOString()},stats:{works:3,words:4800,hits:0,kudos:0,followers:0},viewer:{is_self:actor===owner,following:false,blocked:false},works:books})
 if(p.endsWith('/nova_get_shelf_order')){
  gets++;if(mode==='unavailable')return send(503,{message:'fixture offline'})
  if(b.target_scope==='library'&&actor!==owner){foreignLibraryReads++;return send(403,{message:'denied'})}
  const row=orders[b.target_scope];return send(200,{ids:row.ids,revision:actor===owner?row.revision:null})
 }
 if(p.endsWith('/nova_save_shelf_order')){
  saves++;if(mode==='unavailable'||mode==='save-fail')return send(503,{message:'fixture offline'})
  if(actor!==owner||b.target_owner!==owner)return send(403,{message:'denied'})
  const row=orders[b.target_scope];if(b.expected_revision!==row.revision)return send(200,{state:'conflict',revision:row.revision})
  row.ids=b.ordered_ids;row.revision++;return send(200,{state:'saved',...row})
 }
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(id,route,width=390){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'})
   if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const page=await ctx.newPage();await page.goto(origin+route);const shelf=page.locator('.nova-bookshelf');await shelf.waitFor()
   return {ctx,page,shelf,links:shelf.locator('.nova-shelf-link')}
  }
  const off=process.env.NOVA_QA_FLAG_OFF==='1'
  if(off){
   const t=await open(owner,'/library')
   await t.shelf.getByRole('button',{name:'Organizar estante'}).click()
   await t.shelf.getByRole('button',{name:'Mover '+titles[0]+' para frente'}).click()
   await t.shelf.getByRole('button',{name:'Concluir organização'}).click()
   eq(await t.links.first().getAttribute('href'),'/works/'+books[1].id)
   eq(gets,0);eq(saves,0);await t.ctx.close()
   console.log('Shelf sync flag-off:',checks);return
  }
  const a=await open(owner,'/users/autorqa',320),b=await open(owner,'/users/autorqa',1366)
  const ready=t=>t.shelf.getByText('Ordem sincronizada.',{exact:true}).waitFor()
  await ready(a);await ready(b)
  eq(await a.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
  await a.page.addScriptTag({content:axe.source});eq((await a.page.evaluate(async()=>await axe.run('.nova-shelf-organize',{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']}))).violations.length,0)
  const reorder=async(t,title)=>{await t.shelf.getByRole('button',{name:'Organizar estante'}).click();await t.shelf.getByRole('button',{name:'Mover '+title+' para frente'}).click();await t.shelf.getByRole('button',{name:'Concluir organização'}).click()}
  await reorder(a,titles[0]);await ready(a);eq(orders.profile.ids,[books[1].id,books[0].id,books[2].id])
  await reorder(b,titles[1]);await b.shelf.getByText(/Outra sessão alterou/).waitFor();eq(orders.profile.revision,1)
  await b.shelf.getByRole('button',{name:'Recarregar ordem sincronizada'}).click();await ready(b);eq(await b.links.first().getAttribute('href'),'/works/'+books[1].id)
  const guest=await open(null,'/users/autorqa',390)
  await guest.page.waitForFunction(id=>document.querySelector('.nova-shelf-link')?.getAttribute('href')==='/works/'+id,books[1].id)
  eq(await guest.shelf.getByRole('button',{name:'Organizar estante'}).count(),0)
  const otherViewer=await open(other,'/users/autorqa',390)
  await otherViewer.page.waitForFunction(id=>document.querySelector('.nova-shelf-link')?.getAttribute('href')==='/works/'+id,books[1].id)
  eq(await otherViewer.shelf.getByRole('button',{name:'Organizar estante'}).count(),0)
  eq(await otherViewer.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
  const library=await open(owner,'/library',390);await ready(library);eq(await library.links.first().getAttribute('href'),'/works/'+books[0].id)
  mode='save-fail';await reorder(library,titles[0]);await library.shelf.getByText(/sincronização indisponível/).waitFor()
  eq(orders.library.revision,0);eq(await library.links.first().getAttribute('href'),'/works/'+books[1].id)
  mode='normal';await library.shelf.getByRole('button',{name:'Sincronizar ordem'}).click();await ready(library);eq(orders.library.revision,1)
  const newDevice=await open(owner,'/library',320);await ready(newDevice);eq(await newDevice.links.first().getAttribute('href'),'/works/'+books[1].id)
  eq(await newDevice.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
  // Remote changed while local edit made. Retain draft after reload and
  // require explicit selection before allowing an overwrite.
  await newDevice.shelf.getByRole('button',{name:'Organizar estante'}).click()
  await newDevice.shelf.getByRole('button',{name:'Mover '+titles[1]+' para frente'}).click()
  orders.library={revision:2,ids:[books[2].id,books[0].id,books[1].id]}
  await newDevice.page.reload();await newDevice.shelf.getByText(/Outra sessão alterou/).waitFor()
  await newDevice.page.addScriptTag({content:axe.source});eq((await newDevice.page.evaluate(async()=>await axe.run('.nova-shelf-organize',{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']}))).violations.length,0)
  eq(await newDevice.links.first().getAttribute('href'),'/works/'+books[0].id)
  await newDevice.shelf.getByRole('button',{name:'Manter minha ordem local'}).click();await newDevice.shelf.getByText('Ordem local ainda não sincronizada.').waitFor()
  await newDevice.shelf.getByRole('button',{name:'Sincronizar ordem'}).click();await ready(newDevice);eq(orders.library.revision,3)
  eq(orders.profile.revision,1);eq(foreignLibraryReads,0)
  if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await a.shelf.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/profile-320.png'});await newDevice.shelf.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/library-320.png'});await guest.shelf.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/guest-390.png'})}
  for(const t of [a,b,guest,otherViewer,library,newDevice])await t.ctx.close()
  console.log('Shelf sync browser assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
