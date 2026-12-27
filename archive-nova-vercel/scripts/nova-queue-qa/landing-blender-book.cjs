/** Original Blender hero asset: local landing smoke, actual WebGL opt-in, static fallback. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),fs=require('node:fs'),assert=require('node:assert/strict'),axe=require('axe-core'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
let checks=0
const eq=(a,b,msg)=>{assert.deepEqual(a,b,msg);checks++},yes=(a,msg)=>eq(Boolean(a),true,msg)
const stub=createServer((req,res)=>{const p=new URL(req.url,db).pathname;res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json');if(req.method==='OPTIONS'){res.end('{}');return}if(p.endsWith('/auth/v1/user')){res.statusCode=401;res.end('{}');return}if(p.endsWith('/platform_stats')){res.end(JSON.stringify({works:3,users:4,fandoms:1,words:1200}));return}if(p.endsWith('/public_get_partner_notice')){res.end('null');return}if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags')){res.end('{}');return}res.end('[]')})
async function main(){
 let app,browser
 const out=process.env.NOVA_QA_SCREENSHOTS;if(out)fs.mkdirSync(out,{recursive:true})
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--enable-webgl']})
  async function open(width,theme,{effects='reduced',locale='en',noWebgl=false,motion='reduce'}={}){
   const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<500?2:1,reducedMotion:motion,serviceWorkers:'block',colorScheme:theme})
   await ctx.addInitScript(({theme,effects,locale,noWebgl})=>{localStorage.setItem('archiveNovaTheme',theme);localStorage.setItem('archive-nova:ui-locale:v1',locale);localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette:'archive',background:'default',effects,frame:'archive'}));if(noWebgl){const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){if(type==='webgl'||type==='webgl2')return null;return get.call(this,type,...args)}}},{theme,effects,locale,noWebgl})
   const external=[],requests=[];await ctx.route('**/*',r=>{const u=new URL(r.request().url());if([origin,db].includes(u.origin)||['data:','blob:'].includes(u.protocol)){requests.push(u.pathname);return r.continue()}external.push(u.origin);return r.abort()})
   const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/');return {ctx,p,requests,external,errors}
  }
  async function audit(t,state,width){
   const {p}=t,stage=p.locator('.landing-astral-stage');await p.evaluate(()=>document.activeElement?.blur());await stage.scrollIntoViewIfNeeded();await p.waitForTimeout(150);await p.evaluate(axe.source)
   const result=await p.evaluate(async()=>{const r=await window.axe.run(document.querySelector('.landing-astral-stage'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {v:r.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:r.incomplete.length}})
   console.log('HERO AXE',width,state,JSON.stringify(result));eq(result.v.length,0);yes(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'reflow');if(out)await p.screenshot({path:out+'/landing-book-'+width+'-'+state+'.png',animations:'disabled'})
  }
  for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
   const t=await open(width,theme),p=t.p,stage=p.locator('.landing-astral-stage'),book=stage.locator('.landing-blender-book'),poster=book.locator('img')
   await book.waitFor();await poster.evaluate(async e=>{await e.decode()})
   eq(await stage.getAttribute('data-hero-scene'),'book');eq(await stage.getAttribute('data-scene-motion'),'paused');eq(await book.getAttribute('data-book-phase'),'poster')
   yes(await poster.evaluate(e=>e.naturalWidth>0&&e.naturalHeight>0));yes(await poster.evaluate(e=>e.currentSrc.includes(innerWidth<=720?'hero-book-540.webp':'hero-book-900.webp')))
   eq(await stage.locator('model-viewer').count(),0);eq(t.requests.filter(x=>x.endsWith('.glb')).length,0);eq(await p.locator('.landing-astral-book').count(),0)
   const button=stage.getByRole('button',{name:'Explore 3D books'});yes(await button.evaluate(e=>e.getBoundingClientRect().height>=44));await audit(t,'poster',width)
   await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await stage.getByRole('button',{name:'Explorar livros em 3D'}).waitFor();eq(await book.getAttribute('data-book-phase'),'poster');eq(t.requests.filter(x=>x.endsWith('.glb')).length,0)
   eq(t.errors.length,0);eq(t.external.length,0);await t.ctx.close()
  }
  // Full-motion preference still cycles, pauses, and resumes the existing other scenes.
  const cycle=await open(1366,'dark',{effects:'full',motion:'no-preference'}),cp=cycle.p,cs=cp.locator('.landing-astral-stage')
  await cs.scrollIntoViewIfNeeded();await cp.waitForFunction(()=>document.querySelector('.landing-astral-stage')?.dataset.sceneMotion==='running')
  await cp.waitForFunction(()=>document.querySelector('.landing-astral-stage')?.dataset.heroScene==='writing',{},{timeout:11000})
  yes(await cs.locator('.landing-writing-scene').isVisible());await cs.getByRole('button',{name:'Pause illustration'}).click();await cp.waitForTimeout(5300);eq(await cs.getAttribute('data-hero-scene'),'writing');eq(await cs.getAttribute('data-scene-motion'),'paused')
  await cs.getByRole('button',{name:'Explore 3D books'}).click();eq(await cs.getAttribute('data-hero-scene'),'book');eq(await cs.getAttribute('data-scene-motion'),'paused')
  const viewer=cs.locator('model-viewer');await cs.locator('.landing-blender-book[data-book-phase=ready]').waitFor({timeout:20000})
  eq(await viewer.count(),1);eq(await viewer.evaluate(el=>el.loaded),true);yes(cycle.requests.some(x=>x.endsWith('/nova-3d/hero-book.glb')));eq(cycle.requests.filter(x=>x.endsWith('/nova-3d/hero-book.glb')).length,1)
  await audit(cycle,'webgl',1366)
  await viewer.evaluate(el=>{el.cameraOrbit='-48deg 75deg auto';el.jumpCameraToGoal()});await cp.waitForTimeout(250);const orbit=await viewer.evaluate(el=>el.getCameraOrbit().theta);yes(Math.abs(orbit-(-48*Math.PI/180))<.12);if(out)await cp.screenshot({path:out+'/landing-book-1366-rotate.png',animations:'disabled'})
  await cs.getByRole('button',{name:'Return to illustration'}).click();await cs.locator('model-viewer').waitFor({state:'detached'});eq(await cs.locator('model-viewer').count(),0);eq(await cs.getAttribute('data-scene-motion'),'paused');await cs.locator('.landing-blender-book-poster img').waitFor({state:'visible'});eq(await cs.locator('.landing-blender-book-poster img').isVisible(),true);eq(cycle.external.length,0);eq(cycle.errors.length,0);await cycle.ctx.close()
  // Explicit effects-off and no-WebGL fallback: same real Blender model as render, no GLB fetch.
  const f=await open(390,'dark',{effects:'off',noWebgl:true,locale:'pt-BR'}),fp=f.p,fsStage=fp.locator('.landing-astral-stage')
  await fsStage.locator('img').waitFor();await fp.waitForFunction(()=>document.querySelector('.landing-blender-book img')?.currentSrc.includes('hero-book-solo.webp'));eq(await fsStage.getByRole('button',{name:'Pausar ilustração'}).count(),0)
  await fsStage.getByRole('button',{name:'Explorar livros em 3D'}).click()
  await fsStage.getByText('3D indisponível.',{exact:false}).waitFor();eq(await fsStage.locator('.landing-blender-book').getAttribute('data-book-phase'),'error');eq(await fsStage.locator('img').isVisible(),true);eq(f.requests.filter(x=>x.endsWith('.glb')).length,0);await audit(f,'fallback-pt',390)
  await fsStage.getByRole('button',{name:'Voltar à ilustração'}).click();await fsStage.locator('.landing-blender-book[data-book-phase=poster]').waitFor();eq(await fsStage.locator('.landing-blender-book').getAttribute('data-book-phase'),'poster');eq(f.external.length,0);eq(f.errors.length,0);await f.ctx.close()
  console.log('PASS',checks,'Blender hero browser checks')
 }finally{await browser?.close();app?.kill();stub.closeAllConnections();stub.close()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
