const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),{mkdirSync}=require('node:fs'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..'),axe=require('axe-core')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',uid='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
const user={id:uid,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:uid,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-fixture-signature'].join('.')
const queued=process.env.NOVA_TEST_QUEUE_SIGNUP==='1'
let checks=0,scans=0,signups=0,admissions=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer((req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/signup'||queued&&p==='/auth/v1/token'){if(!queued)signups++;res.end(JSON.stringify({access_token:token,refresh_token:'qa-fixture',expires_in:3600,token_type:'bearer',user}));return}
 if(p==='/auth/v1/user'){if(req.headers.authorization?.includes(token)){res.end(JSON.stringify(user));return}res.statusCode=401;res.end('{}');return}
 if(p.endsWith('/is_username_available')){res.end('true');return}
 if(p.endsWith('/platform_stats')){res.end(JSON.stringify({works:24,users:12,fandoms:3,words:1200}));return}
 if(p.endsWith('/platform_public_settings')){res.end('{}');return}
 res.end('[]')
})
const styles=[['Archive original','archive'],['Medieval','medieval'],['Vitoriano','victorian'],['Cozy','cozy'],['Lo-fi','lofi'],['Praia','beach']]
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of (queued?[390]:[320,390,1366])){
   const ctx=await browser.newContext({viewport:{width,height:width<500?900:1000},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   if(queued){await ctx.route('**/api/nova-queue',r=>{admissions++;return r.fulfill({status:200,contentType:'application/json',body:'{"state":"admitted"}'})});await ctx.route('**/api/nova-signup',r=>{signups++;const data=r.request().postDataJSON();assert.equal(data.acceptedTerms,true);return r.fulfill({status:201,contentType:'application/json',body:'{"state":"created"}'})})}
   const p=await ctx.newPage(),errors=[],ornaments=new Set();p.on('response',r=>{if(r.url().includes('/nova-frames/')&&r.status()===200)ornaments.add(new URL(r.url()).pathname)});p.on('pageerror',e=>errors.push(e.message))
   await p.goto(origin+'/settings/appearance');await p.waitForFunction(()=>document.documentElement.dataset.novaFrame==='archive')
   const group=p.getByRole('group',{name:'Estilos de moldura'});eq(await group.getByRole('button').count(),6)
   const back=p.getByRole('link',{name:'Voltar ao arquivo'})
   const base=await back.evaluate(el=>getComputedStyle(el).boxShadow)
   const tested=new Set()
   for(const theme of ['Claro','Escuro']){
    await p.getByRole('group',{name:'Modo de cor'}).getByRole('button',{name:theme,exact:true}).click()
    for(const [label,frame] of styles){
     await group.getByRole('button',{name:new RegExp('^'+label)}).click()
     await p.waitForFunction(f=>document.documentElement.dataset.novaFrame===f,frame)
     eq(await p.locator('html').getAttribute('data-nova-palette'),'classic')
     eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
     eq(await group.getByRole('button',{name:new RegExp('^'+label)}).getAttribute('aria-pressed'),'true')
     if(frame!=='archive'){const appearance=await back.evaluate(el=>{const s=getComputedStyle(el);return s.borderRadius+'|'+s.boxShadow});tested.add(frame+appearance);assert.notEqual(await back.evaluate(el=>getComputedStyle(el).boxShadow),base);checks++;assert((await back.evaluate(el=>getComputedStyle(el).borderImageSource)).includes('/nova-frames/'+frame+'.svg'));checks++}
     await back.focus();assert((await back.evaluate(el=>getComputedStyle(el).outlineWidth))!=='0px');checks++
     if(width===390){await p.addScriptTag({content:axe.source});const a=await p.evaluate(async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));assert.equal(a.violations.length,0,JSON.stringify(a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))));scans++}
     if(process.env.NOVA_QA_SCREENSHOTS&&width===1366&&theme==='Claro'){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await p.locator('.nova-appearance-hero').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/frame-'+frame+'.png'})}
    }
   }
   assert(tested.size>=5);checks++;eq(ornaments.size,5)
   await group.getByRole('button',{name:/Medieval/}).click()
   await p.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:/Mar Profundo/}).click()
   eq(await p.locator('html').getAttribute('data-nova-frame'),'medieval')
   await p.getByRole('button',{name:'Usar paleta sugerida'}).click();eq(await p.locator('html').getAttribute('data-nova-palette'),'paper');await p.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:/Mar Profundo/}).click()
   await p.reload();await p.waitForFunction(()=>document.documentElement.dataset.novaFrame==='medieval')
   eq(await p.locator('html').getAttribute('data-nova-palette'),'ocean')
   await p.goto(origin+'/');await p.waitForFunction(()=>document.documentElement.dataset.novaFrame==='medieval')
   eq(await p.locator('.landing-button').first().evaluate(el=>getComputedStyle(el).borderRadius),'4px')
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(process.env.NOVA_QA_SCREENSHOTS&&width===1366)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/frame-medieval-landing.png'})
   await p.goto(origin+'/settings/appearance')
   await p.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:/Alto contraste/}).click()
   eq(await p.locator('html').getAttribute('data-nova-frame'),'medieval')
   assert.notEqual(await back.evaluate(el=>getComputedStyle(el).borderRadius),'4px');checks++
   await p.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:/Nova Clássico/}).click()
   await p.emulateMedia({forcedColors:'active'});eq(await back.evaluate(el=>getComputedStyle(el).boxShadow),'none');eq(await back.evaluate(el=>getComputedStyle(el).borderImageSource),'none');await p.emulateMedia({forcedColors:'none'})
   await p.getByRole('button',{name:'Restaurar padrão'}).click()
   eq(await p.locator('html').getAttribute('data-nova-frame'),'archive')
   eq(await p.locator('html').getAttribute('data-theme'),'light')
   if(process.env.NOVA_QA_SCREENSHOTS){await p.locator('.nova-frame-panel').scrollIntoViewIfNeeded();await p.locator('.nova-frame-panel').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/frame-options-'+width+'.png'})}
   eq(errors.length,0)
   if(width===390){
    // New signup in a previously customized device must begin with original.
    await group.getByRole('button',{name:/Vitoriano/}).click();await p.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:/Sakura/}).click()
    await p.goto(origin+'/explore?auth=register');const dialog=p.getByRole('dialog',{name:'Criar conta'});await dialog.waitFor()
    await dialog.getByLabel('Nome de usuário').fill('novaframeqa');await dialog.getByLabel('E-mail').fill('qa@example.invalid');await dialog.getByLabel('Senha').fill('SyntheticQA123!');if(queued)await dialog.getByLabel(/Li a política de privacidade/).check();await dialog.locator('button[type=submit]').click()
    await p.waitForFunction(()=>document.documentElement.dataset.novaFrame==='archive'&&document.documentElement.dataset.novaPalette==='classic')
    eq(signups,1);if(queued)eq(admissions,1)
    const state=await p.evaluate(id=>({guest:JSON.parse(localStorage.getItem('archiveNovaAppearance:v1')),account:JSON.parse(localStorage.getItem('archiveNovaAppearance:v1:account:'+id))}),uid)
    eq(state.guest.frame,'victorian');eq(state.guest.palette,'sakura');eq(state.account.frame,'archive');eq(state.account.palette,'classic')
   }
   await ctx.close()
  }
  console.log('Nova frames assertions:',checks,'axe scans:',scans)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
