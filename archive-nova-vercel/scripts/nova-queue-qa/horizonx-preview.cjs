/** Locally rendered free HorizonX effects. No real accounts or external traffic. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../..'),origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
let checks=0,rendered=0,staticFallback=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const dir=process.env.NOVA_QA_SCREENSHOTS;if(dir)fs.mkdirSync(dir,{recursive:true})
;(async()=>{
 let app,browser
 try{
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin+'/settings/appearance')).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  for(const width of [320,390,768,1366]){
   for(const reducedMotion of ['reduce','no-preference']){
    const c=await browser.newContext({viewport:{width,height:900},reducedMotion,serviceWorkers:'block'})
    const errors=[],external=[]
    await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin)return r.continue();if(u.origin!==db)external.push(u.origin);return r.abort()})
    const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message))
    await p.goto(origin+'/settings/appearance');const panel=p.locator('.nova-horizon-panel');await panel.waitFor();await panel.scrollIntoViewIfNeeded()
    const stage=panel.locator('.nova-horizon-stage')
    eq(await stage.getAttribute('data-active'),'false');eq(await panel.locator('canvas').count(),0);eq(await panel.getByRole('button',{name:'Astral orb'}).getAttribute('aria-pressed'),'true')
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    for(const b of await panel.locator('button').all()){const box=await b.boundingBox();eq(Boolean(box&&box.height>=44),true)}
    await panel.getByRole('button',{name:'Solar eclipse'}).click();eq(await stage.getAttribute('data-scene'),'eclipse');eq(await panel.getByRole('button',{name:'Solar eclipse'}).getAttribute('aria-pressed'),'true')
    if(dir)await panel.screenshot({path:path.join(dir,'horizonx-static-'+width+'-'+reducedMotion+'.png')})
    if(reducedMotion==='reduce'){eq(await panel.getByRole('button',{name:'Animate preview'}).isDisabled(),true);eq(await panel.locator('canvas').count(),0)}
    else {
      for(const [name,scene] of [['Astral orb','orb'],['Solar eclipse','eclipse']]){
        await panel.getByRole('button',{name}).click();await panel.getByRole('button',{name:'Animate preview'}).click()
        await p.waitForFunction(()=>document.querySelector('.nova-horizon-panel canvas')||document.querySelector('.nova-horizon-status')?.textContent.includes('unavailable'),{},{timeout:20000})
        const hasCanvas=await panel.locator('canvas').count()
        if(hasCanvas){rendered++;eq(await stage.getAttribute('data-active'),'true');await p.waitForTimeout(120);if(dir)await panel.screenshot({path:path.join(dir,'horizonx-'+scene+'-'+width+'.png')});if(width===1366&&scene==='orb'){await p.evaluate(()=>scrollTo(0,0));await panel.locator('canvas').waitFor({state:'detached'});eq(await stage.getAttribute('data-active'),'false');await stage.scrollIntoViewIfNeeded();await panel.locator('canvas').waitFor();eq(await stage.getAttribute('data-active'),'true')}await panel.getByRole('button',{name:'Stop preview'}).click();await panel.locator('canvas').waitFor({state:'detached'});eq(await stage.getAttribute('data-active'),'false')}
        else{staticFallback++;eq(await stage.getAttribute('data-active'),'false');eq(await panel.getByText('Graphics acceleration unavailable',{exact:false}).isVisible(),true)}
      }
      await p.emulateMedia({reducedMotion:'reduce'});await p.waitForFunction(()=>document.querySelector('.nova-horizon-toggle')?.disabled===true);eq(await panel.getByRole('button',{name:'Animate preview'}).isDisabled(),true)
    }
    await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await panel.getByRole('heading',{name:'Explore o cosmos'}).waitFor();eq(await panel.getByRole('button',{name:'Animar prévia'}).isDisabled(),true);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    eq(errors,[]);eq(external,[]);await c.close();console.log(width,reducedMotion,'OK',checks)
   }
  }
  // Explicit no-GPU fixture: prove static fallback if the user opts in.
  const c=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'})
  await c.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...args){if(kind==='webgl'||kind==='webgl2'||kind==='experimental-webgl')return null;return original.call(this,kind,...args)}})
  await c.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const p=await c.newPage();await p.goto(origin+'/settings/appearance');const panel=p.locator('.nova-horizon-panel');await panel.scrollIntoViewIfNeeded()
  await panel.getByRole('button',{name:'Animate preview'}).click();await panel.getByText('Graphics acceleration unavailable',{exact:false}).waitFor();eq(await panel.locator('canvas').count(),0);eq(await panel.locator('.nova-horizon-stage').getAttribute('data-active'),'false');await c.close()
  const save=await browser.newContext({viewport:{width:390,height:900},reducedMotion:'no-preference',serviceWorkers:'block'})
  await save.addInitScript(()=>Object.defineProperty(navigator,'connection',{configurable:true,value:Object.assign(new EventTarget(),{saveData:true})}))
  await save.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const sp=await save.newPage();await sp.goto(origin+'/settings/appearance');const lab=sp.locator('.nova-horizon-panel');await lab.scrollIntoViewIfNeeded();eq(await lab.getByRole('button',{name:'Animate preview'}).isDisabled(),true);eq(await lab.locator('canvas').count(),0);await save.close()
  const pref=await browser.newContext({viewport:{width:390,height:900},reducedMotion:'no-preference',serviceWorkers:'block'})
  await pref.addInitScript(()=>localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette:'classic',background:'default',effects:'off'})))
  await pref.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const pp=await pref.newPage();await pp.goto(origin+'/settings/appearance');const plab=pp.locator('.nova-horizon-panel');await plab.scrollIntoViewIfNeeded();eq(await plab.getByRole('button',{name:'Animate preview'}).isDisabled(),true);eq(await plab.locator('canvas').count(),0);await pref.close()
  console.log('PASS',checks,'HorizonX checks; GPU canvas sessions:',rendered,'fallback sessions:',staticFallback)
 }finally{await browser?.close();app?.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
