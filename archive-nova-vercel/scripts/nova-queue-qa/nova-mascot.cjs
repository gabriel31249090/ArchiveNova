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
    await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>document.querySelector('model-viewer')?.paused&&document.querySelector('.nova-mascot-clip-picker button')?.disabled)
    eq(await play.isDisabled(),true)
    if(process.env.NOVA_QA_SCREENSHOTS&&width!==320){await page.locator('.nova-mascot-gallery').scrollIntoViewIfNeeded();await page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/mascot-viewer-'+width+'.png'})}
    await page.getByRole('button',{name:'Voltar à imagem leve'}).click();eq(await page.locator('model-viewer').count(),0)
    eq(errors.length,0);await ctx.close()
   }
  }finally{await browser.close()}
  console.log('Mascot poster/real GLB/viewer/playback/reduced-motion/viewport assertions:',checks)
 }finally{app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
