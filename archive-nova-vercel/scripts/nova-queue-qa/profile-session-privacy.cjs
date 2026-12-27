/** Local-only synthetic account/route transitions. No real payment link or data. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',visitor='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',author='cccccccc-cccc-4ccc-cccc-cccccccccccc'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const calendarDate=new Date();calendarDate.setDate(calendarDate.getDate()-2);const calendarKey=`${calendarDate.getFullYear()}-${String(calendarDate.getMonth()+1).padStart(2,'0')}-${String(calendarDate.getDate()).padStart(2,'0')}`
const tokens={[owner]:tok(owner),[visitor]:tok(visitor)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const profile={id:author,username:'qa_autor',display_name:'Autor QA',created_at:new Date(0).toISOString(),role:'USER',bio:'Fictício',favorite_fandoms:[]}
const sup={enabled:true,message:'Mensagem de apoio QA',pix_key:'fixture-only@example.invalid',pix_receiver_name:'QA Ficticio',pix_city:'CIDADE QA',paypal_url:null,ko_fi_url:null,mercado_pago_url:null,other_label:'Método fictício QA',other_url:'https://example.invalid/support-qa'}
const post=(id,body)=>({id,body,image_urls:[],likes_count:0,comments_count:0,created_at:new Date(0).toISOString()})
const publicPost=post('dddddddd-dddd-4ddd-dddd-dddddddddddd','Post público QA')
const followerPost=post('eeeeeeee-eeee-4eee-eeee-eeeeeeeeeeee','Post restrito QA que só alfa vê')
const book={id:'ffffffff-ffff-4fff-ffff-ffffffffffff',creator_id:author,title:'Obra pública QA',author_username:profile.username,author_display_name:profile.display_name,summary:'Fictícia',rating:'GENERAL',status:'COMPLETE',visibility:'PUBLIC',fandoms:[],tags:[],word_count:800,chapter_count:1,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),kudos_count:0,hits_count:0,bookmarks_count:0,comments_count:0}
let calendarScenario="normal",delay=false,checks=0,profileReads=0,postReads=0,supportReads=0,profileSupportSelects=[]
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const u=new URL(req.url,db),p=u.pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body;try{body=JSON.parse(Buffer.concat(chunks))}catch{body={}}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/get_public_profile')){
  profileReads++;if(actor===visitor)return send(403,{message:'PROFILE_BLOCKED'})
  if(delay&&actor===owner)await new Promise(r=>setTimeout(r,1200))
  return send(200,{profile,stats:{works:1,words:800,hits:0,kudos:0,followers:1},viewer:{is_self:false,following:actor===owner,blocked:false},works:[book],series:[],collections:[]})
 }
 if(p.endsWith('/profiles')){
  if(u.searchParams.has('username'))return actor===visitor?send(200,null):send(200,profile)
  return actor?send(200,{username:'qa_me',display_name:'QA me',role:'USER'}):send(200,null)
 }
 if(p.endsWith('/profile_media_assets'))return send(200,actor===owner?[{kind:'avatar',asset_id:'11111111-1111-4111-8111-111111111111',frames:1,width:200,height:200,duration_ms:0}]:[])
 if(p.endsWith('/nova_profile_media_visibility'))return send(200,{avatar_allowed:actor===owner,banner_allowed:false})
 if(p.endsWith('/profile_contribution_calendar'))return send(200,calendarScenario==='empty'?[]:calendarScenario==='single'?[{date:calendarKey,count:1},{date:'2000-01-01',count:100}]:[{date:calendarKey,count:actor===owner?9:1}])
 if(p.endsWith('/creator_support_profiles')){
  supportReads++;profileSupportSelects.push(u.searchParams.get('select'))
  if(delay&&actor===owner)await new Promise(r=>setTimeout(r,1200))
  return actor===visitor?send(200,null):send(200,u.searchParams.get('select')==='enabled'?{enabled:true}:sup)
 }
 if(p.endsWith('/community_posts')){postReads++;if(delay&&actor===owner)await new Promise(r=>setTimeout(r,1200));return send(200,actor===owner?[followerPost,publicPost]:[publicPost])}
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser,tls
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  const engine=(process.env.NOVA_QA_HORIZONTAL_SCROLL==='1'||process.env.NOVA_QA_ACCOUNT_REFLOW==='1')?require('./browser-engine.cjs'):null
  if(engine)tls=await engine.fixture(3109)
  browser=engine?await engine.launch():await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(route,width=390,id=owner,theme=null,appearance=null){
   const ctx=await browser.newContext({...(tls?.context||{}),viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme||'light'})
   if(engine)await engine.isolateMockNetwork(ctx);if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:tls?.origin||origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>engine?engine.routeLocalFixture(r,tls,db):[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   await ctx.addInitScript(({theme,appearance})=>{localStorage.setItem('archive-nova:ui-locale:v1','pt-BR');if(theme)localStorage.setItem('archiveNovaTheme',theme);if(appearance)localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({...appearance,background:'default'}))},{theme,appearance});const p=await ctx.newPage();await p.goto((tls?.origin||origin)+route);return {ctx,p}
  }
  async function change(t,id){
   await t.ctx.clearCookies()
   if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}])
   await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)
  }
  if(process.env.NOVA_QA_LIBRARY_DEPTH==='1'){await require('./library-profile-depth.cjs').runDepth('profile',v=>open('/users/qa_autor',v.width,owner,v.theme,v),t=>t.p.getByText(followerPost.body,{exact:true}).waitFor());return}
  if(process.env.NOVA_QA_ACCOUNT_REFLOW==='1'){await require('./account-text-reflow.cjs').runAccountReflow('profile',(w,t)=>open('/users/qa_autor',w,owner,t),t=>t.p.getByText(followerPost.body,{exact:true}).waitFor(),'.profile-page');return}
  if(process.env.NOVA_QA_HORIZONTAL_SCROLL==='1'){
   await require('./horizontal-scroll.cjs').runHorizontalScroll('profile',(w,t)=>open('/users/qa_autor',w,owner,t),t=>t.p.getByText(followerPost.body,{exact:true}).waitFor(),'.contribution-scroll',calendarKey.split('-').reverse().join('/'))
   if(process.env.NOVA_QA_BASELINE==='1')return
   for(const mode of ['empty','single']){
    calendarScenario=mode
    const t=await open('/users/qa_autor',320,owner,'dark');await t.p.getByText(followerPost.body,{exact:true}).waitFor()
    const summary=t.p.locator('.contribution-date-list > summary');await summary.focus();await t.p.keyboard.press('Enter')
    if(mode==='empty'){await t.p.getByText('Nenhuma contribuição neste período.',{exact:true}).waitFor();checks++;eq(await t.p.locator('.contribution-date-list table').count(),0);eq(await t.p.locator('.contribution-heatmap-card h2').textContent(),'0 contribuições no último ano')}
    else {await t.p.getByText('1 contribuição',{exact:true}).waitFor();checks++;eq(await t.p.locator('.contribution-date-list tbody tr').count(),1);eq(await t.p.locator('.contribution-heatmap-card h2').textContent(),'1 contribuição no último ano')}
    eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await t.ctx.close()
   }
   return
  }
  if(process.env.NOVA_QA_AUTH_VISUAL==='1'){await require('./authenticated-visual.cjs').runAuthenticatedVisual('profile-session-privacy',[{name:'profile',open:(w,t)=>open('/users/qa_autor',w,owner,t),ready:t=>t.p.getByText(followerPost.body,{exact:true}).waitFor()},{name:'creator-support-public',open:(w,t)=>open('/support/qa_autor',w,owner,t),ready:t=>t.p.getByText('Método fictício QA',{exact:false}).waitFor()}]);return}
  if(process.env.NOVA_QA_LEGACY==='1'){
   const t=await open('/users/qa_autor');await t.p.getByText(followerPost.body,{exact:true}).waitFor()
   await change(t,null);await t.p.waitForTimeout(400);eq(await t.p.getByText(followerPost.body,{exact:true}).count(),1);await t.ctx.close()
   const s=await open('/support/qa_autor');await s.p.getByText('Método fictício QA',{exact:false}).waitFor()
   await change(s,visitor);await s.p.waitForTimeout(400);eq(await s.p.getByText('Método fictício QA',{exact:false}).count()>0,true);await s.ctx.close()
   console.log('Legacy profile and support account-transition defects reproduced');return
  }
  for(const width of [320,390,1366]){
   const t=await open('/users/qa_autor',width);await t.p.getByText(followerPost.body,{exact:true}).waitFor()
   eq(profileSupportSelects.at(-1),'enabled')
   if(process.env.NOVA_QA_MEDIA==='1')await t.p.locator('.profile-avatar-large img').waitFor()
   await change(t,null);await t.p.getByText(followerPost.body,{exact:true}).waitFor({state:'detached'});await t.p.getByText(publicPost.body,{exact:true}).waitFor()
   eq(await t.p.getByText(followerPost.body,{exact:true}).count(),0)
   if(process.env.NOVA_QA_MEDIA==='1'){await t.p.locator('.profile-avatar-large img').waitFor({state:'detached'});checks++}
   await change(t,visitor);await t.p.getByRole('heading',{name:'Este perfil não está disponível para esta conta.'}).waitFor()
   eq(await t.p.getByText(publicPost.body,{exact:true}).count(),0);eq(await t.p.getByRole('link',{name:'Apoiar',exact:true}).count(),0)
   await change(t,owner);await t.p.getByText(followerPost.body,{exact:true}).waitFor();eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await t.ctx.close()
  }
  delay=true
  const before=profileReads,t=await open('/users/qa_autor')
  for(let i=0;i<60&&profileReads===before;i++)await new Promise(r=>setTimeout(r,20))
  eq(profileReads>before,true);await change(t,visitor);await t.p.getByRole('heading',{name:'Este perfil não está disponível para esta conta.'}).waitFor();await t.p.waitForTimeout(1500)
  eq(await t.p.getByText(followerPost.body,{exact:true}).count(),0)
   if(process.env.NOVA_QA_MEDIA==='1'){await t.p.locator('.profile-avatar-large img').waitFor({state:'detached'});checks++};eq(await t.p.getByRole('heading',{name:'Autor QA'}).count(),0);await t.ctx.close();delay=false
  const s=await open('/support/qa_autor');await s.p.getByText('Método fictício QA',{exact:false}).waitFor()
  const qr=s.p.getByAltText('QR Code PIX');await qr.waitFor();const oldQr=await qr.getAttribute('src');await s.p.getByLabel('Valor opcional (R$)').fill('10');await s.p.waitForFunction(old=>{const e=document.querySelector('.pix-qr img');return e&&e.src!==old},oldQr);checks++
  await change(s,visitor);await s.p.getByRole('heading',{name:'Perfil não encontrado.'}).waitFor();eq(await s.p.getByText('Método fictício QA',{exact:false}).count(),0);eq(await s.p.getByAltText('QR Code PIX').count(),0);eq(await s.p.getByText('fixture-only@example.invalid',{exact:true}).count(),0)
  await change(s,owner);await s.p.getByText('Método fictício QA',{exact:false}).waitFor();checks++;await s.ctx.close()
  delay=true
  const b=supportReads,d=await open('/support/qa_autor')
  for(let i=0;i<60&&supportReads===b;i++)await new Promise(r=>setTimeout(r,25))
  eq(supportReads>b,true);await change(d,visitor);await d.p.getByRole('heading',{name:'Perfil não encontrado.'}).waitFor();await d.p.waitForTimeout(1500)
  eq(await d.p.getByText('Método fictício QA',{exact:false}).count(),0);await d.ctx.close()
 }finally{await browser?.close();await tls?.close();app?.kill();stub.close();console.log('Profile/support session privacy assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
