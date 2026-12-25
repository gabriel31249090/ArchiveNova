/** Synthetic local block management UI, no actual user identities. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..'),{mkdirSync}=require('node:fs'),axe=require('axe-core')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',target='cccccccc-cccc-4ccc-accc-cccccccccccc',inactive='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[owner]:tok(owner),[other]:tok(other)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const initial=[{id:target,username:'qa_autor_com_nome_extenso',display_name:'Autor QA de nome longo para celular'},{id:inactive,username:null,display_name:null}]
let lists={[owner]:structuredClone(initial),[other]:[]},mode='normal',gets=0,writes=0,checks=0,lastWrite=null
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let b;try{b=JSON.parse(Buffer.concat(chunks))}catch{b={}}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/nova_my_blocked_profiles')){
  gets++;if(!actor||actor!==b.target_owner)return send(403,{message:'denied'})
  if(mode==='offline')return send(503,{message:'offline'})
  if(mode==='malformed')return send(200,{offset:b.offset_count,has_more:false,items:[{id:target,username:'<script>',display_name:null}]})
  const copy=structuredClone(lists[actor]);if(mode==='delayed')await new Promise(r=>setTimeout(r,1200))
  return send(200,{offset:b.offset_count,has_more:copy.length>b.offset_count+50,items:copy.slice(b.offset_count,b.offset_count+50)})
 }
 if(p.endsWith('/nova_set_user_block')){
  writes++;lastWrite=structuredClone(b);if(!actor||actor!==b.target_owner)return send(403,{message:'denied'})
  if(mode==='offline')return send(503,{message:'offline'})
  if(b.desired_blocked===false)lists[actor]=lists[actor].filter(x=>x.id!==b.target_user)
  return send(200,b.desired_blocked)
 }
 if(p.endsWith('/get_public_profile'))return send(200,{profile:{id:target,username:'qa_autor_com_nome_extenso',display_name:'Autor QA',created_at:new Date(0).toISOString(),role:'USER'},stats:{works:0,words:0,hits:0,kudos:0,followers:0},viewer:{is_self:false,following:false,blocked:false},works:[]})
 if(p.endsWith('/profiles'))return send(200,{username:'qa_me',display_name:'QA Me',role:'USER'})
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
  async function open(id,width=390,route='/settings/blocks'){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'})
   if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const p=await ctx.newPage();const response=await p.goto(origin+route);return {ctx,p,response}
  }
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  if(process.env.NOVA_QA_FLAG_OFF==='1'){
   const t=await open(owner);eq(await t.p.getByRole('heading',{name:'Pessoas bloqueadas'}).count(),0);eq(gets,0);eq(writes,0);await t.ctx.close();return
  }
  const guest=await open(null,320);await guest.p.getByText('Entre na sua conta para ver seus bloqueios.').waitFor();eq(gets,0);await guest.ctx.close()
  for(const width of [320,390,1366]){
   lists[owner]=structuredClone(initial);const t=await open(owner,width)
   await t.p.getByRole('button',{name:'Desbloquear @qa_autor_com_nome_extenso'}).waitFor()
   eq(await t.p.locator('.nova-blocks-row').count(),2);eq(await t.p.getByText('Conta indisponível',{exact:true}).count(),1)
   eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(width===390&&process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await t.p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/blocks-390.png'})}
   await t.p.addScriptTag({content:axe.source});const scan=await t.p.evaluate(()=>axe.run('.nova-blocks-page',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));eq(scan.violations.map(v=>v.id),[])
   const before=writes
   await t.p.getByRole('button',{name:'Desbloquear @qa_autor_com_nome_extenso'}).click()
   const dialog=t.p.getByRole('dialog');await dialog.waitFor();await dialog.getByRole('button',{name:'Cancelar',exact:true}).click();eq(writes,before)
   await t.p.getByRole('button',{name:'Desbloquear @qa_autor_com_nome_extenso'}).click();await dialog.getByRole('button',{name:'Desbloquear',exact:true}).click()
   await t.p.getByText('Conta desbloqueada.').waitFor();await t.p.getByRole('button',{name:'Desbloquear @qa_autor_com_nome_extenso'}).waitFor({state:'detached'})
   eq(lastWrite,{target_owner:owner,target_user:target,desired_blocked:false})
   await t.p.getByText('Conta indisponível',{exact:true}).waitFor();eq(lists[owner].length,1);eq(await t.p.locator('.nova-blocks-row').count(),1)
   await change(t,other);await t.p.getByText('Nenhuma conta bloqueada nesta página.').waitFor();eq(await t.p.locator('.nova-blocks-row').count(),0)
   await t.ctx.close()
  }
  lists[owner]=Array.from({length:51},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),username:'qa_lista_'+i,display_name:null}))
  const t=await open(owner,390);await t.p.locator('.nova-blocks-row').first().waitFor();eq(await t.p.locator('.nova-blocks-row').count(),50)
  await t.p.getByRole('button',{name:'Próxima página'}).click();await t.p.getByText('Página 2',{exact:true}).waitFor();await t.p.getByRole('button',{name:'Desbloquear @qa_lista_50'}).waitFor();eq(await t.p.locator('.nova-blocks-row').count(),1)
  await t.p.getByRole('button',{name:'Página anterior'}).click();await t.p.getByText('Página 1',{exact:true}).waitFor();await t.p.getByRole('button',{name:'Desbloquear @qa_lista_0'}).waitFor();eq(await t.p.locator('.nova-blocks-row').count(),50);await t.ctx.close()
  mode='delayed';lists[owner]=structuredClone(initial);const g0=gets,s=await open(owner)
  for(let i=0;i<50&&gets===g0;i++)await new Promise(r=>setTimeout(r,25))
  await change(s,null);await s.p.getByText('Entre na sua conta para ver seus bloqueios.').waitFor();await s.p.waitForTimeout(1500);eq(await s.p.locator('.nova-blocks-row').count(),0);await s.ctx.close()
  mode='malformed';const m=await open(owner);await m.p.getByText('Não foi possível consultar seus bloqueios.').waitFor();eq(await m.p.locator('.nova-blocks-row').count(),0)
  mode='normal';await m.p.getByRole('button',{name:'Tentar novamente'}).click();await m.p.locator('.nova-blocks-row').first().waitFor();eq(await m.p.locator('.nova-blocks-row').count(),2);await m.ctx.close()
 }finally{await browser?.close();app?.kill();stub.close();console.log('Block management browser assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
