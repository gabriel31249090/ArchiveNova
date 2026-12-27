const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),{mkdirSync}=require('node:fs'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const axe=process.env.NOVA_QA_ACCESSIBILITY==='1'?require('axe-core'):null
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
let calls=0,checks=0,axeScans=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer((req,res)=>{
 calls++;const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.statusCode=401;res.end('{}');return}
 if(p.endsWith('/platform_stats')){res.end(JSON.stringify({works:24,users:12,fandoms:3,words:1200}));return}
 if(p.endsWith('/platform_public_settings')){res.end('{}');return}
 res.end('[]')
})
const contrast=(a,b)=>{const lum=h=>{if(/^#[0-9a-f]{3}$/i.test(h))h='#'+Array.from(h.slice(1),x=>x+x).join('');const rgb=h.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]};const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [320,390,1366]){
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:'light'})
   await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'));await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());const p=await ctx.newPage()
   await p.goto(origin+'/settings/appearance');await p.getByRole('heading',{name:'O arquivo do seu jeito.'}).waitFor()
   const rootEl=p.locator('html');await p.waitForFunction(()=>document.documentElement.dataset.novaPalette==='classic')
   eq(await rootEl.getAttribute('data-theme'),'light');eq(await rootEl.getAttribute('data-nova-background'),'default')
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   for(const [name,id] of [['Nova Clássico','classic'],['Biblioteca Astral','astral'],['Papel & Âmbar','paper'],['Aurora','aurora'],['Alto contraste','contrast'],['Mar Profundo','ocean'],['Sakura','sakura'],['Noir Editorial','noir'],['Bosque','forest'],['Café & Canela','coffee'],['Lavanda','lavender'],['Aero Cristal','aero']]){
    await p.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:new RegExp(name)}).click()
    eq(await rootEl.getAttribute('data-nova-palette'),id)
    for(const [label,mode] of [['Claro','light'],['Escuro','dark']]){
     await p.getByRole('group',{name:'Modo de cor'}).getByRole('button',{name:label,exact:true}).click()
     eq(await rootEl.getAttribute('data-theme'),mode)
     const colors=await rootEl.evaluate(el=>{const s=getComputedStyle(el);return Object.fromEntries(['--bg','--surface','--surface-2','--text','--muted','--accent','--accent-fill'].map(key=>[key,s.getPropertyValue(key).trim()]))})
     for(const [a,b] of [['--text','--bg'],['--text','--surface'],['--muted','--surface'],['--muted','--surface-2'],['--accent','--surface']]){const ratio=contrast(colors[a],colors[b]);assert(ratio>=4.5,mode+' '+id+' '+a+'/'+b+' ratio '+ratio);checks++}
     const fill=mode==='dark'?colors['--accent-fill']:colors['--accent'];assert(contrast(fill,'#ffffff')>=4.5,mode+' '+id+' button');checks++
   if(axe&&width===390){await p.addScriptTag({content:axe.source});const result=await p.evaluate(async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));assert.equal(result.violations.length,0,JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))));axeScans++}
     eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
     if(process.env.NOVA_QA_SCREENSHOTS&&width===1366&&mode==='dark'){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await p.locator('.nova-appearance-hero').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/appearance-palette-'+id+'.png'})}
    }
   }
   await p.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:/Biblioteca Astral/}).click()
   await p.getByRole('group',{name:'Modo de cor'}).getByRole('button',{name:'Sistema',exact:true}).click()
   await p.emulateMedia({colorScheme:'dark'});await p.waitForFunction(()=>document.documentElement.dataset.theme==='dark');eq(await rootEl.getAttribute('data-theme'),'dark')
   await p.emulateMedia({colorScheme:'light'});await p.waitForFunction(()=>document.documentElement.dataset.theme==='light');eq(await rootEl.getAttribute('data-theme'),'light')
   await p.getByRole('group',{name:'Modo de cor'}).getByRole('button',{name:'Escuro',exact:true}).click()
   await p.getByRole('group',{name:'Fundo do site'}).getByRole('button',{name:/Constelações/}).click();eq(await rootEl.getAttribute('data-nova-background'),'stars')
   await p.getByRole('group',{name:'Efeitos visuais'}).getByRole('button',{name:/Desligados/}).click();eq(await rootEl.getAttribute('data-nova-effects'),'off')
   const stored=await p.evaluate(()=>({appearance:JSON.parse(localStorage.getItem('archiveNovaAppearance:v1')),mode:localStorage.getItem('archiveNovaTheme')}));eq(stored.appearance.palette,'astral');eq(stored.mode,'dark')
   if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/appearance-effects-'+width+'.png'});await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/appearance-astral-'+width+'.png'})}
   await p.reload();await p.waitForFunction(()=>document.documentElement.dataset.novaPalette==='astral');eq(await rootEl.getAttribute('data-nova-effects'),'off')
   await p.goto(origin+'/');await p.waitForFunction(()=>document.documentElement.dataset.novaPalette==='astral')
   const hero=p.locator('.landing-astral-stage'),book=p.locator('.landing-blender-book')
   eq(await hero.getAttribute('data-hero-scene'),'book');eq(await book.isVisible(),true)
   eq(await book.locator('img').getAttribute('src'),'/nova-3d/hero-book-solo.webp')
   eq(await p.getByRole('button',{name:'Pausar ilustração'}).count(),0)
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   await p.getByRole('navigation',{name:'Conheça as áreas do Archive Nova'}).waitFor()
   const directory=p.getByRole('navigation',{name:'Diretório do Archive Nova'})
   for(const href of ['/explore','/feed','/classics','/library','/write','/dashboard','/publish','/collaboration','/posts','/settings/profile','/settings/appearance','/settings/privacy','/faq','/trust','/sac','/support','/advertise'])eq(await directory.locator('a[href="'+href+'"]').count(),1)
   eq(await p.locator('a[href="mailto:gabriel31249090@gmail.com"]').count(),1)
   await p.getByRole('navigation',{name:'Conheça as áreas do Archive Nova'}).getByRole('link',{name:'Contato e ajuda'}).click()
   eq(await p.evaluate(()=>location.hash),'#contato')
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   await p.locator('.landing-project-info').scrollIntoViewIfNeeded()
   if(process.env.NOVA_QA_SCREENSHOTS){await p.locator('.landing-project-info').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/landing-contact-'+width+'.png'});await p.locator('.landing-directory').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/landing-footer-'+width+'.png'})}
   await p.evaluate(()=>{localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette:'astral',background:'default',effects:'full'}));window.dispatchEvent(new Event('archive-nova:appearance-change'));window.scrollTo(0,0)})
   await p.waitForFunction(()=>document.documentElement.dataset.novaEffects==='full')
   eq(await book.locator('img').getAttribute('src'),'/nova-3d/hero-book-900.webp')
   eq(await book.locator('img').isVisible(),true)
   eq(await p.locator('.landing-astral-star').count(),9)
   eq(await book.locator('picture').evaluate(el=>getComputedStyle(el).animationName),'none')
   if(process.env.NOVA_QA_SCREENSHOTS)await hero.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/landing-book-'+width+'.png'})

   if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/landing-hero-'+width+'.png'})
   if(width===1366){
    await p.emulateMedia({reducedMotion:'no-preference'})
    await hero.scrollIntoViewIfNeeded()
    const mark=p.locator('.landing-nav .landing-brand-mark')
    const before=await mark.evaluate(el=>getComputedStyle(el).transform)
    await p.locator('.landing-nav .landing-brand').hover()
    await p.waitForTimeout(300)
    assert.notEqual(await mark.evaluate(el=>getComputedStyle(el).transform),before);checks++
    const pause=p.getByRole('button',{name:'Pausar ilustração'})
    await pause.waitFor()
    const captionBounds=await p.locator('.landing-astral-caption').boundingBox(),toggleBounds=await pause.boundingBox()
    assert(captionBounds.y+captionBounds.height<=toggleBounds.y+1,'caption must not overlap pause control');checks++
    await p.waitForFunction(()=>document.querySelector('.landing-astral-stage')?.dataset.heroScene==='writing',{},{timeout:9000})
    eq(await p.locator('.landing-writing-scene').isVisible(),true)
    if(process.env.NOVA_QA_SCREENSHOTS){await p.waitForTimeout(600);await hero.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/landing-writing-1366.png'})}
    await pause.click();await p.waitForTimeout(5200);eq(await hero.getAttribute('data-hero-scene'),'writing')
    await p.getByRole('button',{name:'Retomar ilustração'}).click()
    await p.waitForFunction(()=>document.querySelector('.landing-astral-stage')?.dataset.heroScene==='stack',{},{timeout:9000})
    eq(await p.locator('.landing-stack-volume').count(),3)
    if(process.env.NOVA_QA_SCREENSHOTS){await p.waitForTimeout(600);await hero.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/landing-stack-1366.png'})}
    await p.locator('.landing-directory').scrollIntoViewIfNeeded()
    await p.waitForFunction(()=>document.querySelector('.landing-astral-stage')?.dataset.sceneMotion==='paused')
    await p.waitForTimeout(5200);eq(await hero.getAttribute('data-hero-scene'),'stack')
    await p.emulateMedia({reducedMotion:'reduce'})
    await p.waitForFunction(()=>document.querySelector('.landing-astral-stage')?.dataset.heroScene==='book')
    eq(await mark.evaluate(el=>getComputedStyle(el).transform),'none')
    eq(await pause.count(),0)
   }
   if(width===390){
    await p.emulateMedia({reducedMotion:'no-preference'});await hero.scrollIntoViewIfNeeded()
    await p.waitForFunction(()=>document.querySelector('.landing-astral-stage')?.dataset.heroScene==='writing',{},{timeout:9000})
    await p.waitForTimeout(600);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    const pencil=await p.locator('.landing-pencil').boundingBox(),sceneBounds=await hero.boundingBox();assert(pencil.x>=sceneBounds.x&&pencil.x+pencil.width<=sceneBounds.x+sceneBounds.width,'pencil fully in scene');checks++
    if(process.env.NOVA_QA_SCREENSHOTS)await hero.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/landing-writing-390.png'})
    await p.waitForFunction(()=>document.querySelector('.landing-astral-stage')?.dataset.heroScene==='stack',{},{timeout:9000})
    await p.waitForTimeout(600);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    if(process.env.NOVA_QA_SCREENSHOTS)await hero.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/landing-stack-390.png'})
    await p.emulateMedia({reducedMotion:'reduce'});await p.waitForFunction(()=>document.querySelector('.landing-astral-stage')?.dataset.heroScene==='book')
   }
   if(axe&&width===390){await p.addScriptTag({content:axe.source});const result=await p.evaluate(async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));assert.equal(result.violations.length,0,JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))));axeScans++}
   await p.route('**/rpc/platform_stats',r=>r.fulfill({status:500,contentType:'application/json',body:'{}',headers:{'Access-Control-Allow-Origin':origin}}))
   await Promise.all([p.waitForResponse(r=>r.url().endsWith('/rpc/platform_stats')&&r.status()===500),p.reload()]);await p.waitForFunction(()=>document.querySelector('.landing-v4-metrics strong')?.textContent==='—')
   eq(await p.locator('.landing-v4-metrics strong').first().textContent(),'—')
   await p.unroute('**/rpc/platform_stats')
   await p.getByRole('link',{name:'Personalizar aparência ↗'}).click();await p.getByRole('heading',{name:'O arquivo do seu jeito.'}).waitFor()
   await p.getByRole('group',{name:'Fundo do site'}).getByRole('button',{name:/Liso/}).click();eq(await p.evaluate(()=>getComputedStyle(document.body,'::before').display),'none')
   await p.goto(origin+'/explore');await p.waitForFunction(()=>document.documentElement.dataset.novaBackground==='plain');eq(await rootEl.getAttribute('data-theme'),'dark')
   if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/appearance-explore-'+width+'.png'})
   if(width<800)await p.getByRole('button',{name:'Abrir menu',exact:true}).first().click()
   const theme=p.getByRole('button',{name:'Tema claro',exact:true});await theme.waitFor();await theme.click()
   await p.waitForFunction(()=>document.documentElement.dataset.theme==='light');eq(await rootEl.getAttribute('data-nova-palette'),'astral')
   await p.getByRole('link',{name:'Aparência',exact:true}).first().click();await p.getByRole('heading',{name:'O arquivo do seu jeito.'}).waitFor()
   await p.getByRole('button',{name:'Restaurar padrão'}).click();eq(await rootEl.getAttribute('data-nova-palette'),'classic');eq(await rootEl.getAttribute('data-theme'),'light');eq(await rootEl.getAttribute('data-nova-background'),'default')
   await p.evaluate(()=>{localStorage.setItem('archiveNovaAppearance:v1','{"palette":"<script>","background":"url(foo)","effects":"junk"}');localStorage.setItem('archiveNovaTheme','nonsense')});await p.reload();await p.waitForFunction(()=>document.documentElement.dataset.novaPalette==='classic')
   eq(await rootEl.getAttribute('data-theme'),'light');eq(await rootEl.getAttribute('data-nova-effects'),'full')
   // Modern home shell and older archive shell agree on the same preference.
   await p.goto(origin+'/home');await p.waitForFunction(()=>document.documentElement.dataset.novaPalette==='classic');eq(await rootEl.getAttribute('data-theme'),'light')
   if(width<800)await p.getByRole('button',{name:'Abrir menu',exact:true}).first().click()
   await p.getByRole('button',{name:'Tema escuro',exact:true}).click();await p.waitForFunction(()=>document.documentElement.dataset.theme==='dark')
   eq(await rootEl.getAttribute('data-nova-palette'),'classic')
   await ctx.close()
  }
  const shared=await browser.newContext({viewport:{width:390,height:844}})
  await shared.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
  const a=await shared.newPage(),b=await shared.newPage()
  await a.goto(origin+'/settings/appearance');await b.goto(origin+'/settings/appearance')
  await a.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:/Aurora/}).click()
  await b.waitForFunction(()=>document.documentElement.dataset.novaPalette==='aurora')
  eq(await b.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:/Aurora/}).getAttribute('aria-pressed'),'true')
  await shared.close()
  const blocked=await browser.newContext({viewport:{width:390,height:844}})
  await blocked.addInitScript(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='archiveNovaAppearance:v1'||key==='archiveNovaTheme')throw new Error('blocked QA');return original.apply(this,arguments)}})
  const bp=await blocked.newPage();await bp.goto(origin+'/settings/appearance');await bp.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:/Papel & Âmbar/}).click()
  eq(await bp.locator('html').getAttribute('data-nova-palette'),'paper');eq(await bp.locator('.nova-appearance-reset [role=status]').innerText(),'Preferências aplicadas nesta aba; o navegador bloqueou o armazenamento.')
  await blocked.close()
  console.log('Nova Appearance assertions:',checks,'axe scans:',axeScans)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
