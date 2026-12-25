const {chromium}=require('playwright'),{mkdirSync}=require('node:fs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3149',fixturePort=Number(process.env.NOVA_TEST_FIXTURE_PORT||3129),db='http://127.0.0.1:'+fixturePort;let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{for await(const _ of req){};res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');if(req.method==='OPTIONS'){res.end();return}res.setHeader('Content-Type','application/json');if(req.url.endsWith('/auth/v1/user')){res.statusCode=401;res.end(JSON.stringify({message:'QA visitor'}));return}res.end('[]')})
;(async()=>{
 await new Promise(ok=>stub.listen(fixturePort,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3149'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_PROFILE_MEDIA_ENABLED:'true',SUPABASE_URL:db,SUPABASE_SECRET_KEY:'qa-only'},stdio:'ignore'})
 try{
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  try{
   for(const width of [320,390,1366]){
    const ctx=await browser.newContext({viewport:{width,height:width<500?850:1000},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:'no-preference'})
    await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
    // Synthetic local preference events; not a real device or OS network change.
    if(width===390)await ctx.addInitScript(()=>{const connection=new EventTarget();connection.saveData=false;Object.defineProperty(navigator,'connection',{configurable:true,value:connection})})
    const page=await ctx.newPage(),net=[],errors=[]
    page.on('request',r=>net.push(r.url()));page.on('pageerror',e=>errors.push(e.message))
    if(width===390){
     await page.goto(origin+'/home')
     const home=page.locator('.nova-mascot-compact');await home.waitFor();await home.scrollIntoViewIfNeeded()
     eq(net.some(u=>u.endsWith('.glb')),false);eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
     eq(await home.getByRole('link',{name:'Conhecer em 3D'}).getAttribute('href'),'/mascot')
     if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await home.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/mascot-home-390.png'})}
    }
    await page.goto(origin)
    const teaser=page.locator('.nova-mascot-teaser');await teaser.waitFor();await teaser.scrollIntoViewIfNeeded()
    eq(await page.locator('model-viewer').count(),0);eq(await page.evaluate(()=>Boolean(customElements.get('model-viewer'))),false);eq(net.some(u=>u.endsWith('.glb')),false);eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    if(process.env.NOVA_QA_SCREENSHOTS&&width!==320){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await teaser.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/mascot-landing-'+width+'.png'})}
    await teaser.getByRole('link',{name:'Conhecer em 3D'}).click()
    await page.getByRole('button',{name:'Carregar modelo 3D'}).waitFor()
    eq(await page.locator('model-viewer').count(),0);eq(net.some(u=>u.endsWith('.glb')),false)
    eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    await page.getByRole('button',{name:'Carregar modelo 3D'}).click()
    await page.getByRole('button',{name:'Voltar à imagem leve'}).waitFor();await page.waitForFunction(()=>document.activeElement?.textContent==='Voltar à imagem leve');eq(await page.getByRole('button',{name:'Voltar à imagem leve'}).evaluate(e=>e===document.activeElement),true)
    await page.locator('model-viewer').waitFor({timeout:20000})
    await page.waitForFunction(()=>{const e=document.querySelector('model-viewer');return e?.loaded&&e.availableAnimations?.includes('jump')},{timeout:30000})
    eq(await page.locator('model-viewer').evaluate(e=>e.availableAnimations.length),15)
    eq(await page.locator('#nova-model-clip option').count(),15)
    if(width===1366){const box=await page.locator('model-viewer').boundingBox();const theta=await page.locator('model-viewer').evaluate(e=>e.getCameraOrbit().theta);await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.mouse.down();await page.mouse.move(box.x+box.width*.72,box.y+box.height*.5,{steps:12});await page.mouse.up();await page.waitForTimeout(350);eq(Math.abs(await page.locator('model-viewer').evaluate(e=>e.getCameraOrbit().theta)-theta)>.05,true);if(process.env.NOVA_QA_SCREENSHOTS){await page.locator('model-viewer').evaluate(e=>e.scrollIntoView({block:'center'}));await page.waitForTimeout(200);await page.locator('model-viewer').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/mascot-rotation.png'})};}
    eq(net.filter(u=>u.endsWith('/nova-mascot/mascot.glb')).length,1)
    eq(await page.locator('model-viewer').evaluate(e=>e.paused),true)
    const controls=page.locator('.nova-mascot-controls[aria-label="Animações do mascote"]');const play=controls.getByRole('button',{name:'Reproduzir',exact:true});await play.waitFor()
    await controls.getByLabel('Animação 3D').selectOption('wave');await play.click();await page.waitForFunction(()=>{const e=document.querySelector('model-viewer');return e.animationName==='wave'&&!e.paused&&e.currentTime>.12})
    eq(await page.locator('model-viewer').evaluate(e=>e.animationName),'wave')
    if(process.env.NOVA_QA_SCREENSHOTS&&width!==320){await page.locator('.nova-mascot-gallery').scrollIntoViewIfNeeded();await page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/mascot-active-'+width+'.png'})}
    if(width===1366){
     for(const [label,name] of [['Caminhada','walk'],['Sentado','sit'],['Descanso','idle-free'],['Reverência','bow'],['Pulo','jump'],['Comemoração','delight'],['Corrida circular','run-circle'],['Ler livro','read-context'],['Mostrar livro','recommend'],['Retirar livro','retrieve'],['Cochilar','sleepy'],['Procurar caminho','lost'],['Escrever nota','writing-note'],['Consultar papel','paper-note']]){
      await controls.getByLabel('Animação 3D').selectOption(name);await play.click()
      await page.waitForFunction(expected=>{const e=document.querySelector('model-viewer');return e.animationName===expected&&e.currentTime>.12},name)
      eq(await page.locator('model-viewer').evaluate(e=>e.animationName),name)
      if(process.env.NOVA_QA_SCREENSHOTS&&['walk','sit','jump','read-context','retrieve','writing-note','paper-note','idle-free'].includes(name)){
       await page.locator('model-viewer').evaluate((e,name)=>{e.pause();e.currentTime=.80;e.cameraOrbit=name==='walk'?'-70deg 75deg 8.6m':name==='writing-note'||name==='paper-note'?'-16deg 62deg 8.6m':'-16deg 75deg 8.6m';e.jumpCameraToGoal();e.scrollIntoView({block:'center'})},name)
       await page.waitForTimeout(300)
       await page.locator('model-viewer').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/mascot-clip-'+name+'.png'})
      }
     }
    }
    if(width===390){
     const same=await page.locator('model-viewer').elementHandle()
     await page.evaluate(()=>{navigator.connection.saveData=true;navigator.connection.dispatchEvent(new Event('change'))});await page.waitForFunction(()=>document.querySelector('model-viewer')?.paused&&document.querySelector('.nova-mascot-clip-picker button')?.disabled);eq(await play.isDisabled(),true)
     await page.evaluate(()=>{navigator.connection.saveData=false;navigator.connection.dispatchEvent(new Event('change'))});await page.waitForFunction(()=>!document.querySelector('.nova-mascot-clip-picker button')?.disabled);eq(await same.evaluate(e=>e.paused),true)
     await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))});await page.locator('model-viewer').waitFor({state:'detached'});eq(await same.evaluate(e=>!e.isConnected&&!e.src&&e.paused),true);eq(await page.locator('.nova-mascot-stage img').isVisible(),true)
     await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});await page.locator('.nova-mascot-stage').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));await page.waitForFunction(()=>document.querySelector('.nova-mascot-stage')?.dataset.loaded==='true');eq(await same.evaluate(e=>e===document.querySelector('model-viewer')&&e.paused),true);eq(net.filter(u=>u.endsWith('/nova-mascot/mascot.glb')).length,1);await same.dispose()
    }
    await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>document.querySelector('model-viewer')?.paused&&document.querySelector('.nova-mascot-clip-picker button')?.disabled)
    eq(await play.isDisabled(),true)
    if(process.env.NOVA_QA_SCREENSHOTS&&width!==320){await page.locator('.nova-mascot-gallery').scrollIntoViewIfNeeded();await page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/mascot-viewer-'+width+'.png'})}
    const retained=await page.locator('model-viewer').elementHandle()
    await page.getByRole('button',{name:'Voltar à imagem leve'}).press('Enter');await page.locator('model-viewer').waitFor({state:'detached'});await page.waitForFunction(e=>!e.isConnected&&!e.src&&e.paused,retained)
    eq(await page.locator('model-viewer').count(),0);eq(await retained.evaluate(e=>!e.isConnected&&!e.src&&e.paused&&e.getBoundingClientRect().width===0),true)
    await page.waitForFunction(()=>document.activeElement?.textContent==='Carregar modelo 3D');eq(await page.getByRole('button',{name:'Carregar modelo 3D'}).evaluate(e=>e===document.activeElement),true)
    eq(await page.locator('.nova-mascot-stage img').isVisible(),true)
    await page.locator('.nova-mascot-stage').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));await page.getByRole('button',{name:'Carregar modelo 3D'}).press('Enter');await page.waitForFunction(()=>{const e=document.querySelector('model-viewer');return e?.loaded&&document.querySelector('.nova-mascot-stage')?.dataset.loaded==='true'})
    eq(await retained.evaluate(e=>document.querySelector('model-viewer')===e),true);eq(await retained.evaluate(e=>e.paused),true);eq(await play.isDisabled(),true);eq(net.filter(u=>u.endsWith('/nova-mascot/mascot.glb')).length,1)
    await page.getByRole('button',{name:'Voltar à imagem leve'}).press('Enter');await page.locator('model-viewer').waitFor({state:'detached'});eq(await page.locator('.nova-mascot-stage img').isVisible(),true);eq(await retained.evaluate(e=>!e.isConnected&&!e.src&&e.paused),true)
    if(width===390){
     // The identity handle is held only in this functional test, not in the
     // route memory lab. The optional weak cache must not activate before click.
     await page.getByRole('link',{name:'Voltar ao Archive Nova'}).press('Enter');await page.waitForURL(origin+'/');const again=page.locator('.nova-mascot-teaser').getByRole('link',{name:'Conhecer em 3D'});await again.waitFor();eq(await page.locator('model-viewer').count(),0)
     await again.press('Enter');await page.waitForURL('**/mascot');await page.getByRole('button',{name:'Carregar modelo 3D'}).waitFor();eq(await page.locator('model-viewer').count(),0);eq(net.filter(u=>u.endsWith('/nova-mascot/mascot.glb')).length,1)
     await page.locator('.nova-mascot-stage').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));await page.getByRole('button',{name:'Carregar modelo 3D'}).press('Enter');await page.waitForFunction(()=>document.querySelector('.nova-mascot-stage')?.dataset.loaded==='true')
     eq(await retained.evaluate(e=>e===document.querySelector('model-viewer')&&e.paused),true);eq(net.filter(u=>u.endsWith('/nova-mascot/mascot.glb')).length,1)
     await page.getByRole('button',{name:'Voltar à imagem leve'}).press('Enter');await page.locator('model-viewer').waitFor({state:'detached'});eq(await retained.evaluate(e=>!e.isConnected&&!e.src&&e.paused),true)
    }
    await retained.dispose()
    eq(errors.length,0);await ctx.close()
   }
  }finally{await browser.close()}
  console.log('Mascot poster/real GLB/viewer/playback/reduced-motion/viewport assertions:',checks)
 }finally{app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
