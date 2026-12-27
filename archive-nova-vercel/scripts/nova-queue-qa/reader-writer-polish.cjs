/** Local visual comparison fixture. Only fictional content/accounts; no production traffic. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync,writeFileSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
const origin=('http://127.0.0.1:'+Number(process.env.NOVA_QA_APP_PORT||3180)),db=('http://127.0.0.1:'+Number(process.env.NOVA_QA_DB_PORT||3179)),owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',did='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',cid='cccccccc-cccc-4ccc-accc-cccccccccccc',second='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',wid='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const title='The Quiet Observatory · QA'
const firstTitle='A window into the sky'
const paragraphs=['The evening light slipped across the observatory windows. The young cartographer opened her notebook and drew a line between two distant stars.','No one had mapped the sky beyond the mountains. She remembered the stories that her grandmother had told her and wondered how far a single page could travel.','A small constellation emerged above the horizon. The wind carried the smell of rain and old paper.']
const html=paragraphs.map(p=>'<p>'+p+'</p>').join('')
const chapter=(id,n)=>({id,work_id:wid,title:n===1?firstTitle:'The second lantern',content_html:n===1?html:'<p>A second lantern shone softly.</p>',content:n===1?html:'<p>A second lantern shone softly.</p>',content_json:{},word_count:70,position:n,chapter_number:n,revision:1,status:'PUBLISHED',updated_at:new Date(0).toISOString(),notes_before:n===1?'A fictional note from the author.':null})
const draft={id:did,title,revision:1,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),chapters:[chapter(cid,1),chapter(second,2)]}
const detail={work:{id:wid,creator_id:second,title,summary:'An imaginary story about mapping the night sky.',visibility:'PUBLIC',status:'ONGOING',rating:'GENERAL',published_at:'2026-01-01',author_username:'qa-author',author_display_name:'Fictional Author',language:'en',fandoms:['Original works'],tags:['Fantasy','Mystery'],chapter_count:2,word_count:133,hits_count:3,kudos_count:2,comments_count:0,allow_comments:true},chapters:draft.chapters}
let writes=[],external=0,checks=0
const baseline=process.env.NOVA_QA_BASELINE==='1',out=process.env.NOVA_QA_SCREENSHOTS||'/tmp/nova-writer-reader-polish'
const measurements=[],eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++}
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,auth=(req.headers.authorization||'').includes(token)
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p==='/auth/v1/user')return auth?send(200,user):send(401,{message:'No test user'})
 if(p.endsWith('/get_writer_draft'))return auth?send(200,draft):send(403,{message:'DENIED'})
 if(p.endsWith('/writer_workspace_state'))return auth?send(200,{assets:[],annotations:[],versions:[],activity:[],beta_invites:[],beta_feedback:[]}):send(403,{message:'DENIED'})
 if(p.endsWith('/personalized_home'))return send(200,{viewer:{authenticated:auth},stats:{works:12,users:8,fandoms:2,words:1500},recent:[],recommended:[],following:[],continue_reading:[],fandoms:[]})
 if(p.endsWith('/get_work_detail'))return send(200,detail)
 if(p.endsWith('/get_reader_preferences'))return send(200,null)
 if(p.endsWith('/get_reading_progress'))return send(200,null)
 if(p.endsWith('/save_writer_draft')){writes.push('writer');return send(200,{ok:true,conflict:false,draft_revision:2,chapter_revision:2,updated_at:new Date(0).toISOString()})}
 if(/(?:record_history|save_reading_progress|save_reader_preferences)$/.test(p))writes.push(p.split('/').pop())
 if(/\/profiles$/.test(p))return auth?send(200,{id:owner,username:'qa',display_name:'QA',role:'USER',status:'ACTIVE'}):send(200,null)
 return send(200,p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags')?'':[])
})
async function main(){
 await new Promise(ok=>stub.listen(Number(process.env.NOVA_QA_DB_PORT||3179),'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(Number(process.env.NOVA_QA_APP_PORT||3180))],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 mkdirSync(out,{recursive:true})
 try{
 for(let i=0;i<100;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
 const variants=process.env.NOVA_QA_DEPTH_VARIANTS==='1'
  ?['medieval','victorian','cozy','lofi','beach'].map(frame=>({theme:'dark',width:390,frame,palette:'classic',effects:'full'})).concat([{theme:'light',width:390,frame:'archive',palette:'contrast',effects:'full'},{theme:'dark',width:390,frame:'victorian',palette:'classic',effects:'off'}])
  :['light','dark'].flatMap(theme=>[320,390,1366].map(width=>({theme,width,frame:'archive',palette:'classic',effects:'full'})))
 const shadow=locator=>locator.evaluate(e=>getComputedStyle(e).boxShadow)
 const depth=async(locator,label,flat)=>{await locator.waitFor({state:'visible'});eq((await shadow(locator))==='none',flat,label+' depth')}
 for(const {theme,width,frame,palette,effects} of variants)for(const type of ['writer-local','writer-cloud','reader','home']){
  const flat=palette==='contrast'||effects==='off'
  const locale=theme==='light'?'pt-BR':'en',authenticated=type==='home'||type==='writer-cloud'||(type==='reader'&&theme==='dark')
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme})
  await ctx.addInitScript(({theme,locale,title,firstTitle,html,owner,frame,palette,effects})=>{
   localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette,frame,background:'default',effects}));localStorage.setItem('archiveNovaTheme',theme);localStorage.setItem('archive-nova:ui-locale:v1',locale)
   if(!localStorage.getItem('archive-nova:writer:draft:v1'))localStorage.setItem('archive-nova:writer:draft:v1',JSON.stringify({version:1,title,chapterTitle:firstTitle,content:html,updatedAt:'2026-01-01T00:00:00Z'}))
   for(const key of ['guest',owner])if(!localStorage.getItem('archive-nova:reader:prefs:v1:'+key))localStorage.setItem('archive-nova:reader:prefs:v1:'+key,JSON.stringify({theme:theme.toUpperCase(),font:'SERIF',font_size:19,line_height:1.8,width:760,focus:false}))
  },{theme,locale,title,firstTitle,html,owner,frame,palette,effects})
  if(authenticated)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());if([origin,db].includes(u.origin)||['blob:','data:'].includes(u.protocol))return r.continue();external++;return r.abort()})
  const p=await ctx.newPage(),name=type+'-'+width+'-'+theme+'-'+frame+'-'+palette+'-'+effects
  await p.goto(origin+(type==='reader'?'/works/'+wid:type==='writer-cloud'?'/write/'+did:type==='home'?'/home':'/write'))
  if(type==='home'){const cta=p.locator('.home-v47 .home-v47-actions .nova-home-write');await depth(cta,name+' Home CTA',flat);eq(await cta.getAttribute('href'),'/write');eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await p.screenshot({path:out+'/'+name+'-top.png'});await ctx.close();console.log(name,'OK');continue}
  const box=p.locator(type==='reader'?'.public-reader-rich':'.tiptap.story-editor-content')
  await box.waitFor({timeout:30000})
  await p.waitForFunction(t=>document.body.innerText.includes(t),paragraphs[0])
  await p.waitForTimeout(300)
  eq(await p.locator('html').getAttribute('data-nova-frame'),frame)
  eq(await p.locator('html').getAttribute('data-nova-palette'),palette)
  eq(await p.locator('html').getAttribute('data-nova-effects'),effects)
  const mainAction=p.locator(type==='reader'?'.reader-primary-reading':'.writer-action-button.primary')
  await depth(mainAction,name+' primary',flat)
  await depth(p.locator(type==='reader'?'.reader-pro-controls':'.writer-toolbar-v5'),name+' panel',flat)
  if(frame!=='archive'&&!flat)eq(await mainAction.evaluate(e=>getComputedStyle(e).backgroundImage!=='none'),true,name+' frame detail')
  const initialText=await box.innerText()
  eq(paragraphs.every(t=>initialText.includes(t)),true,name+' source copy')
  eq(await p.evaluate(()=>document.documentElement.lang),locale,name+' locale')
  const reflow=await p.evaluate(()=>({doc:document.documentElement.scrollWidth,view:innerWidth}))
  if(!baseline)eq(reflow.doc<=width+1,true,name+' reflow')
  await p.screenshot({path:out+'/'+name+'-top.png'})
  await box.scrollIntoViewIfNeeded();await p.evaluate(()=>{const node=document.querySelector('.public-reader-rich,.tiptap.story-editor-content');if(node){const r=node.getBoundingClientRect();if(r.top<120||r.top>300)scrollBy(0,r.top-160)}})
  await p.screenshot({path:out+'/'+name+'-content.png'})
  if(type==='reader'){
   const controls=p.locator('.reader-pro-controls'),buttons=controls.locator('button'),pref=buttons.nth(2)
   if(!baseline){
    const cta=p.locator('.reader-primary-reading');eq(await cta.innerText(),locale==='en'?'Read chapter':'Ler capítulo');eq(await cta.getAttribute('href'),'#nova-reader-chapter');eq(await p.locator('#nova-reader-chapter').count(),1);eq(await p.locator('.public-chapter-sidebar [aria-current=step]').count(),1);
    await cta.focus();eq(await cta.evaluate(e=>e===document.activeElement),true);await cta.press('Enter');eq(new URL(p.url()).hash,'#nova-reader-chapter');
    eq(await cta.evaluate(e=>parseFloat(getComputedStyle(e).transitionDuration)<=0.001),true);
   }
   await pref.focus();await pref.press('Enter');await p.locator('.reader-pro-panel').waitFor()
   eq(await pref.getAttribute('aria-expanded'),'true')
   await depth(p.locator('.reader-pro-panel'),name+' preferences panel',flat)
   await depth(pref,name+' expanded action',flat)
   await depth(buttons.first(),name+' decrement',flat)
   eq(await shadow(p.locator('.public-chapter-footer button').first()),'none',name+' disabled previous is flat')
   if(!flat)eq((await shadow(buttons.first()))!==(await shadow(pref)),true,name+' raised vs expanded distinct')
   await buttons.nth(1).click();await p.waitForFunction(()=>getComputedStyle(document.querySelector('.public-reader-rich')).fontSize==='20px');eq(await box.innerText(),initialText)
   await p.screenshot({path:out+'/'+name+'-controls.png'})
   await pref.click();eq(await pref.getAttribute('aria-expanded'),'false')
   await p.locator('.public-chapter-sidebar nav button').nth(1).click()
   eq((await box.innerText()).includes('A second lantern shone softly.'),true)
   if(!baseline)eq(await p.locator('.public-chapter-sidebar nav button').nth(1).getAttribute('aria-current'),'step')
   await p.locator('.public-chapter-sidebar nav button').first().click();eq(await box.innerText(),initialText)
   eq(await p.locator('.public-comments textarea').count(),1)
   for(let i=0;i<3;i++){const b=await buttons.nth(i).boundingBox();if(!baseline)eq(b.width>=44&&b.height>=44,true)}
  }else{
   const more=p.locator('.writer-more-tools-button'),details=p.locator('.writer-toolbar-more')
   if(!baseline){
    eq(await p.locator('.writer-v5').evaluate(e=>{const s=getComputedStyle(e);return s.getPropertyValue('--writer-panel').trim()===s.getPropertyValue('--surface').trim()}),true);
    eq(await p.locator('.writer-mode-switch button[aria-pressed=true]').count(),1);
    eq(await p.locator('.writer-action-button.primary').evaluate(e=>parseFloat(getComputedStyle(e).transitionDuration)<=0.001),true);
    if(width<=900){eq((await p.locator('.writer-document-title').boundingBox()).width>=160,true);eq(await p.locator('.writer-topbar-v5').evaluate(e=>getComputedStyle(e).position),'relative');eq((await p.locator('.writer-action-button.primary').boundingBox()).height>=44,true)}
   }
   await depth(p.locator('.writer-toolbar-v5 .writer-tool-button').first(),name+' formatting',flat)
   if(width<=900){await more.focus();await more.press('Enter');eq(await more.getAttribute('aria-expanded'),'true');await depth(details,name+' expanded tools',flat);await p.screenshot({path:out+'/'+name+'-controls.png'});eq(await details.evaluate(e=>getComputedStyle(e).visibility),'visible');await more.press('Enter');eq(await more.getAttribute('aria-expanded'),'false')}
   else eq(await details.evaluate(e=>getComputedStyle(e).visibility),'visible')
   eq(await box.innerText(),initialText)
   if(type==='writer-cloud'){
    const workspace=p.locator('.writer-xp-launcher');await workspace.click();await p.locator('.writer-xp-dock.open').waitFor();await p.locator('.writer-xp-loading').waitFor({state:'hidden'});await depth(p.locator('.writer-xp-tabs button').first(),name+' workspace tab',flat);await p.screenshot({path:out+'/'+name+'-workspace.png'});eq(await p.locator('.writer-xp-dock.open').count(),1);await p.locator('.writer-xp-head button').click();await p.locator('.writer-xp-dock.open').waitFor({state:'hidden'})
   }
  }
  measurements.push({name,reflow,theme:await p.locator('html').getAttribute('data-theme')})
  await ctx.close();console.log(name,'OK')
 }
 eq(external,0,'external requests');eq(writes.filter(x=>x==='writer').length,0,'no writer saves from purely visual reading')
 console.log('PASS',checks,'reader/writer visual checks, baseline',baseline)
 }finally{writeFileSync(out+'/measurements.json',JSON.stringify(measurements,null,2));await browser?.close();app.kill();stub.closeAllConnections();stub.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
