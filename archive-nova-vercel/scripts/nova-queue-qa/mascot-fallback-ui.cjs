/** Synthetic local renderer error and close-during-load journeys. */
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright')
const root=path.resolve(__dirname,'../..'),origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',asset=origin+'/nova-mascot/mascot.glb'
const stub=createServer(async(req,res)=>{for await(const _ of req){};res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS');res.setHeader('content-type','application/json');if(req.method==='OPTIONS')return res.end('{}');if(req.url.includes('/auth/v1/user')){res.statusCode=401;return res.end('{}')}res.end('[]')})
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++},sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function main(){let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok));app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await sleep(250)}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  for(const [width,scenario] of [[320,'error'],[1366,'error'],[390,'cancel'],[390,'exhausted']]){
   const ctx=await browser.newContext({viewport:{width,height:width===1366?1000:844},serviceWorkers:'block',reducedMotion:'no-preference'}),p=await ctx.newPage(),errors=[]
   try{
    await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());let mode=scenario,requests=0,release
    await ctx.route(url=>url.origin===origin&&url.pathname==='/nova-mascot/mascot.glb',async r=>{requests++;if(mode==='error'||mode==='exhausted'){return r.fulfill({status:503,contentType:'text/plain',body:'Synthetic fixture: source temporarily unavailable'})}if(mode==='cancel'){await new Promise(ok=>{release=ok});try{await r.continue()}catch{}return}return r.continue()})
    p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/mascot');const load=p.getByRole('button',{name:'Carregar modelo 3D'}),close=p.getByRole('button',{name:'Voltar à imagem leve'}),poster=p.locator('.nova-mascot-stage img'),viewer=p.locator('model-viewer')
    await load.waitFor();eq(requests,0);eq(await poster.isVisible(),true);await p.locator('.nova-mascot-stage').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await load.press('Enter');await close.waitFor()
    if(scenario==='error'||scenario==='exhausted'){
     const notice=p.getByText('O visualizador 3D não está disponível neste dispositivo.',{exact:false});await notice.waitFor({timeout:20000});await viewer.waitFor({state:'detached'});eq(await poster.isVisible(),true);eq(requests,1);eq(await p.locator('.nova-mascot-clip-picker').count(),0)
     if(scenario==='exhausted'){
      for(let i=1;i<=2;i++){await p.getByRole('button',{name:'Tentar novamente'}).press('Enter');for(let k=0;k<100&&requests<i+1;k++)await sleep(30);eq(requests,i+1);await p.waitForFunction(n=>document.querySelector('.nova-mascot-fallback')?.textContent?.includes(n===2?'Recarregue':'não está disponível'),i);await viewer.waitFor({state:'detached'});eq(requests,i+1);eq(await poster.isVisible(),true)}
      eq(await p.getByRole('button',{name:'Tentar novamente'}).count(),0);await close.press('Enter');await load.waitFor();await load.press('Enter');await notice.waitFor();eq(requests,3);eq(await viewer.count(),0);eq(await poster.isVisible(),true);eq(errors.length,0);continue
     }
     mode='allow';if(width===320){await p.getByRole('button',{name:'Tentar novamente'}).press('Enter')}else{await close.press('Enter');await load.waitFor();eq(await load.evaluate(e=>e===document.activeElement),true);eq(await notice.count(),0);await p.locator('.nova-mascot-stage').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await load.press('Enter')}
    }else{
     for(let i=0;i<80&&!release;i++)await sleep(50);assert(release,'waiting for synthetic delayed GLB request');eq(requests,1);await close.press('Enter');await viewer.waitFor({state:'detached'});eq(await poster.isVisible(),true);mode='allow';release();await p.waitForTimeout(800);eq(await viewer.count(),0);eq(await p.locator('.nova-mascot-clip-picker').count(),0);eq(await load.evaluate(e=>e===document.activeElement),true);await p.locator('.nova-mascot-stage').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await load.press('Enter')
    }
    try{await p.waitForFunction(()=>document.querySelector('.nova-mascot-stage')?.dataset.loaded==='true',{},{timeout:20000})}catch(e){console.log(JSON.stringify({width,scenario,requests,notice:await p.locator('.nova-mascot-fallback').innerText().catch(()=>null),model:await viewer.count()?await viewer.evaluate(el=>({src:el.src,loaded:el.loaded,visible:el.modelIsVisible})):null}));throw e}eq(await viewer.evaluate(e=>e.availableAnimations.length),15);if(scenario==='error'||scenario==='cancel')eq(requests,2);eq(await viewer.evaluate(e=>e.paused),true);eq(await p.getByRole('button',{name:'Reproduzir',exact:true}).isEnabled(),true);await close.press('Enter');await viewer.waitFor({state:'detached'});eq(await poster.isVisible(),true);eq(errors.length,0);console.log(JSON.stringify({width,scenario,requests}))
   }finally{await ctx.close()}
  }
  console.log('Mascot failure/cancellation assertions:',checks)
 }finally{await browser?.close();app?.kill();stub.close()}
}
main().catch(error=>{console.error(error.stack);process.exitCode=1})
