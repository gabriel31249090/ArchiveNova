/** Local-only compiled UI fixture, no real account, media or external request. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
const axe=require('axe-core')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const token={[owner]:tok(owner),[other]:tok(other)}
const session=id=>({access_token:token[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const pref={mode:'dark',palette:'astral',background:'stars',frame:'victorian',effects:'reduced',surprises:false}
const rows={[owner]:{revision:0,prefs:null},[other]:{revision:0,prefs:null}}
let checks=0,gets=0,writes=0,behavior='normal',lastWrite=null,foreignAttempt=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,auth=req.headers.authorization||'',actor=Object.keys(token).find(id=>auth.includes(token[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let b;try{b=JSON.parse(Buffer.concat(chunks))}catch{b={}}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/nova_get_appearance_copy')||p.endsWith('/nova_write_appearance_copy')){
  if(!actor||actor!==b.target_owner){foreignAttempt++;return send(403,{message:'denied'})}
  const row=rows[actor]
  if(p.endsWith('/nova_get_appearance_copy')){
   gets++;if(behavior==='offline')return send(503,{message:'offline'})
   if(behavior==='malformed')return send(200,{state:'saved',revision:1,prefs:{...pref,background:'https://example.invalid/private'}})
   const result={state:row.prefs?'saved':'empty',...structuredClone(row)}
   if(behavior==='delayed'){await new Promise(r=>setTimeout(r,1200))}
   if(behavior==='stall'){await new Promise(r=>setTimeout(r,12000))}
   return send(200,result)
  }
  writes++;lastWrite=structuredClone(b)
  if(behavior==='offline')return send(503,{message:'offline'})
  if(b.expected_revision!==row.revision)return send(200,{state:'conflict',revision:row.revision})
  row.revision++;row.prefs=b.operation==='clear'?null:b.new_prefs
  return send(200,{state:row.prefs?'saved':'empty',...row})
 }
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
  async function open(id,width=390,theme='light'){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme})
   if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)||['blob:','data:'].includes(new URL(r.request().url()).protocol)?r.continue():r.abort())
   const p=await ctx.newPage();await p.goto(origin+'/settings/appearance')
   await p.getByRole('heading',{name:'O arquivo do seu jeito.'}).waitFor()
   return {ctx,p,panel:p.locator('.nova-appearance-copy')}
  }
  const off=process.env.NOVA_QA_FLAG_OFF==='1'
  if(off){
   const t=await open(owner)
   eq(await t.panel.count(),0);eq(gets,0);eq(writes,0)
   await t.p.getByRole('group',{name:'Modo de cor'}).getByRole('button',{name:'Escuro',exact:true}).click()
   eq(await t.p.locator('html').getAttribute('data-theme'),'dark');eq(writes,0)
   await t.ctx.close();return
  }
  const guest=await open(null,320);eq(await guest.panel.getByRole('button').count(),0);eq(gets,0);eq(writes,0);await guest.ctx.close()
  for(const [width,theme] of [[320,'light'],[390,'dark'],[1366,'light']]){
   rows[owner]={revision:0,prefs:null};rows[other]={revision:0,prefs:null}
   const t=await open(owner,width,theme),p=t.p,b=t.panel
   const button=name=>b.getByRole('button',{name,exact:true})
   await button('Consultar cópia').waitFor()
   const beforeGets=gets,beforeWrites=writes
   eq(await button('Salvar aparência na conta').isDisabled(),true)
   // Change local appearance freely, without network or implicit cloud sync.
   await p.getByRole('group',{name:'Modo de cor'}).getByRole('button',{name:'Escuro',exact:true}).click()
   await p.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:/Biblioteca Astral/}).click()
   await p.getByRole('group',{name:'Fundo do site'}).getByRole('button',{name:/Constelações/}).click()
   await p.getByRole('group',{name:'Estilos de moldura'}).getByRole('button',{name:/Vitoriano/}).click()
   await p.getByRole('group',{name:'Efeitos visuais'}).getByRole('button',{name:/Reduzidos/}).click()
   await p.getByLabel('Pequenas surpresas').uncheck().catch(()=>{})
   eq(gets,beforeGets);eq(writes,beforeWrites)
   await button('Consultar cópia').click();await b.getByRole('status').filter({hasText:'Ainda não há'}).waitFor()
   eq(gets,beforeGets+1);eq(await button('Salvar aparência na conta').isEnabled(),true)
   await button('Salvar aparência na conta').click();await b.getByRole('status').filter({hasText:'Cópia salva'}).waitFor()
   eq(lastWrite.target_owner,owner);eq(lastWrite.expected_revision,0);eq(lastWrite.new_prefs.mode,'dark');eq(lastWrite.new_prefs.palette,'astral');eq(lastWrite.new_prefs.background,'stars');eq(lastWrite.new_prefs.frame,'victorian');eq(lastWrite.new_prefs.effects,'reduced');eq(Object.keys(lastWrite.new_prefs).length,6)
   if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await b.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/appearance-copy-saved-'+width+'.png'})}
   await p.addScriptTag({content:axe.source})
   const savedAudit=await p.evaluate(()=>axe.run('.nova-appearance-copy',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}))
   eq(savedAudit.violations.map(v=>v.id),[])
   const localBefore=await p.evaluate(()=>JSON.parse(localStorage.getItem('archiveNovaAppearance:v1:account:'+'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa')))
   eq(localBefore.palette,'astral');eq(await p.locator('html').getAttribute('data-nova-palette'),'astral')
   // The second session sees the saved copy but does not automatically apply it.
   const second=await open(owner,width,theme);await second.panel.getByRole('button',{name:'Consultar cópia'}).click()
   await second.panel.getByRole('status').filter({hasText:'Cópia disponível'}).waitFor()
   eq(await second.p.locator('html').getAttribute('data-nova-palette'),'classic')
   await second.panel.getByRole('button',{name:'Aplicar cópia neste navegador'}).click()
   eq(await second.p.locator('html').getAttribute('data-nova-palette'),'astral');eq(await second.p.locator('html').getAttribute('data-theme'),'dark')
   // A third account never sees the owner's copy.
   const stranger=await open(other,width);await stranger.panel.getByRole('button',{name:'Consultar cópia'}).click();await stranger.panel.getByRole('status').filter({hasText:'Ainda não há'}).waitFor();eq(await stranger.panel.getByRole('button',{name:'Aplicar cópia neste navegador'}).count(),0);await stranger.ctx.close()
   // Synthetic device-only preference. No URL or media content in cloud payload.
   await p.evaluate(()=>{const key='archiveNovaAppearance:v1:account:'+'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';const v=JSON.parse(localStorage.getItem(key));localStorage.setItem(key,JSON.stringify({...v,background:'custom'}));window.dispatchEvent(new Event('archive-nova:appearance-change'))})
   eq(await p.locator('html').getAttribute('data-nova-background'),'custom')
   await button('Aplicar cópia neste navegador').click();eq(await p.locator('html').getAttribute('data-nova-background'),'custom')
   await button('Substituir cópia pela aparência local').click();await b.getByRole('status').filter({hasText:'Cópia salva'}).waitFor()
   eq(lastWrite.new_prefs.background,null);eq(Object.keys(lastWrite.new_prefs).length,6)
   // A stale revision on the second device cannot overwrite.
   await second.panel.getByRole('button',{name:'Substituir cópia pela aparência local'}).click();await second.panel.getByRole('status').filter({hasText:'mudou em outro dispositivo'}).waitFor()
   eq(rows[owner].revision,2);eq(rows[owner].prefs.background,null)
   await second.panel.getByRole('button',{name:'Consultar cópia'}).click();await second.panel.getByRole('status').filter({hasText:'Cópia disponível'}).waitFor()
   await second.panel.getByRole('button',{name:'Aplicar cópia neste navegador'}).click()
   eq(await second.p.locator('html').getAttribute('data-nova-background'),'stars')
   // Clear confirmation is explicit. Cancel does not delete; clear does not reset local.
   await button('Excluir cópia da conta').click();await button('Cancelar').click();eq(rows[owner].revision,2)
   await button('Excluir cópia da conta').click();await button('Confirmar exclusão').click();await b.getByRole('status').filter({hasText:'Cópia excluída'}).waitFor()
   eq(rows[owner].prefs,null);eq(rows[owner].revision,3);eq(await p.locator('html').getAttribute('data-nova-background'),'custom')
   await second.panel.getByRole('button',{name:'Substituir cópia pela aparência local'}).click();await second.panel.getByRole('status').filter({hasText:'mudou em outro dispositivo'}).waitFor();eq(rows[owner].prefs,null)
   await second.ctx.close()
   behavior='offline';await button('Consultar cópia').click();await b.getByRole('status').filter({hasText:'Não foi possível'}).waitFor();eq(await button('Salvar aparência na conta').isDisabled(),true);eq(await p.locator('html').getAttribute('data-nova-palette'),'astral')
   behavior='malformed';await button('Consultar cópia').click();await b.getByRole('status').filter({hasText:'Não foi possível'}).waitFor();eq(await button('Aplicar cópia neste navegador').count(),0)
   behavior='normal';eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await b.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/appearance-copy-error-'+width+'.png'})}
   const result=await p.evaluate(()=>axe.run('.nova-appearance-copy',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}))
   eq(result.violations.map(v=>v.id),[])
   await t.ctx.close()
  }
  behavior='stall'
  const stalled=await open(owner,390);await stalled.panel.getByRole('button',{name:'Consultar cópia'}).click()
  await stalled.panel.getByRole('status').filter({hasText:'Não foi possível'}).waitFor({timeout:16000})
  eq(await stalled.panel.getByRole('button',{name:'Consultar cópia'}).isEnabled(),true)
  behavior='normal';await stalled.panel.getByRole('button',{name:'Consultar cópia'}).click()
  await stalled.panel.getByRole('status').filter({hasText:'Ainda não há'}).waitFor();checks++
  await stalled.ctx.close()
  // Delayed response from an earlier session cannot apply or expose a saved copy after sign-out.
  rows[owner]={revision:1,prefs:pref};behavior='delayed'
  const t=await open(owner,390);await t.panel.getByRole('button',{name:'Consultar cópia'}).click();await t.p.waitForTimeout(100)
  await t.ctx.clearCookies()
  await t.p.evaluate(()=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:'SIGNED_OUT',session:null});c.close()})
  await t.panel.getByText('Entre na sua conta',{exact:false}).waitFor()
  await t.p.waitForTimeout(1500)
  eq(await t.panel.getByRole('button',{name:'Aplicar cópia neste navegador'}).count(),0)
  eq(await t.p.locator('html').getAttribute('data-nova-palette'),'classic')
  eq(foreignAttempt,0);await t.ctx.close()
 }finally{await browser?.close();app?.kill();stub.close();console.log('Appearance copy browser assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
