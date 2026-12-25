const {chromium}=require('playwright'),{spawn,execFileSync}=require('node:child_process'),assert=require('node:assert/strict'),{mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync}=require('node:fs'),{tmpdir}=require('node:os'),{deflateSync}=require('node:zlib'),root=require('node:path').resolve(__dirname,'../..'),path=require('node:path')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',out=process.env.NOVA_QA_SCREENSHOTS||'/tmp/nova-wallpaper-tests',fixture=mkdtempSync(path.join(tmpdir(),'nova-wallpaper-qa-'))
const {createServer}=require('node:http'),axe=require('axe-core')
const stub=createServer((req,res)=>{res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Content-Type','application/json');if(req.url?.includes('/auth/v1/user')){res.writeHead(401);res.end('{}')}else res.end(req.url?.endsWith('/platform_stats')?'{"works":0,"users":0,"fandoms":0,"words":0}':'[]')})
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
function crc32(buf){let c=0xffffffff;for(const x of buf){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^(0xedb88320&-(c&1))}return(c^0xffffffff)>>>0}
function chunk(type,data){const name=Buffer.from(type),n=Buffer.alloc(4),crc=Buffer.alloc(4);n.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([name,data])));return Buffer.concat([n,name,data,crc])}
function makeFixture(){const w=1000,h=650,raw=Buffer.alloc((w*3+1)*h),header=Buffer.alloc(13);header.writeUInt32BE(w,0);header.writeUInt32BE(h,4);header[8]=8;header[9]=2;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*(w*3+1)+1+x*3,k=Math.hypot((x-w/2)/w,(y-h/2)/h),c=Math.floor(k*90)%5===0?[239,164,199]:[23,39,63];raw[i]=c[0];raw[i+1]=c[1];raw[i+2]=c[2]}writeFileSync(path.join(fixture,'picture.png'),Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]))}
makeFixture()
for(const [name,duration] of [['short',3],['long',16]])execFileSync('ffmpeg',['-v','error','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=8','-t',String(duration),'-an','-c:v','libvpx','-b:v','120k',path.join(fixture,name+'.webm')])
;(async()=>{
 mkdirSync(out,{recursive:true})
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [320,390,1366]){
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'no-preference'})
   if(process.env.NOVA_QA_RESOURCE_LIFECYCLE==='1')await ctx.addInitScript(()=>{
    const active=new Set(),create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL)
    window.__novaBlobProbe={active,documentId:Math.random()}
    URL.createObjectURL=blob=>{const url=create(blob);active.add(url);return url}
    URL.revokeObjectURL=url=>{active.delete(url);return revoke(url)}
   })
   let external=0,uploads=0
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||u.origin===db||u.protocol==='blob:'){if(r.request().method()==='POST'&&u.origin===origin&&u.pathname.includes('wallpaper'))uploads++;return r.continue()}external++;return r.abort()})
   const p=await ctx.newPage();const panel=p.locator('.nova-wallpaper-settings'),local=p.locator('.nova-local-wallpaper')
   await p.goto(origin+'/settings/appearance');await panel.waitFor();const input=panel.getByLabel('Escolher imagem ou vídeo')
   await input.setInputFiles({name:'blocked.gif',mimeType:'image/gif',buffer:Buffer.alloc(20)});await panel.getByRole('status').filter({hasText:'Use JPG'}).waitFor();checks++
   const oversizedHeader=readFileSync(path.join(fixture,'picture.png'));oversizedHeader.writeUInt32BE(7000,16);await input.setInputFiles({name:'oversize-header.png',mimeType:'image/png',buffer:oversizedHeader});await panel.getByRole('status').filter({hasText:'Dimensão da imagem acima do limite'}).waitFor();checks++
   await input.setInputFiles(path.join(fixture,'picture.png'));await panel.getByRole('status').filter({hasText:'Nenhum arquivo foi enviado'}).waitFor();await local.waitFor();eq(await local.getAttribute('data-wallpaper-kind'),'image');eq(await local.locator('video').count(),0)
   await panel.getByRole('slider',{name:/Intensidade/}).press('End');await panel.getByLabel('Enquadramento').selectOption('contain');await panel.getByRole('button',{name:'Aplicar meu fundo'}).click();await panel.getByRole('status').filter({hasText:'Enquadramento salvo'}).waitFor()
   await p.waitForFunction(()=>document.querySelector('.nova-local-wallpaper')?.style.opacity==='0.45');eq(await local.locator('img').evaluate(e=>e.style.objectFit),'contain')
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(width===390){await p.addScriptTag({content:axe.source});const r=await p.evaluate(async()=>await axe.run('.nova-wallpaper-settings',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));if(r.violations.length)console.error(JSON.stringify(r.violations.map(v=>v.id)));eq(r.violations.length,0)}
   await panel.screenshot({path:path.join(out,'wallpaper-settings-'+width+'.png')})
   await p.reload();await p.waitForFunction(()=>document.querySelector('.nova-local-wallpaper')?.dataset.wallpaperKind==='image');eq(await local.evaluate(e=>e.style.opacity),'0.45')
   await p.goto(origin+'/explore');await local.waitFor();eq(await local.getAttribute('data-wallpaper-kind'),'image');await p.screenshot({path:path.join(out,'wallpaper-explore-'+width+'.png')})
   await p.goto(origin+'/write');await p.waitForTimeout(400);eq(await local.count(),0)
   await p.goto(origin+'/library');await p.waitForTimeout(400);eq(await local.count(),0)
   await p.goto(origin+'/settings/appearance');await panel.waitFor()
   await input.setInputFiles(path.join(fixture,'long.webm'));await panel.getByRole('status').filter({hasText:'no máximo 15 segundos'}).waitFor();checks++
   await input.setInputFiles(path.join(fixture,'short.webm'));await panel.getByRole('status').filter({hasText:'Nenhum arquivo foi enviado'}).waitFor()
   await p.waitForFunction(()=>document.querySelector('.nova-local-wallpaper')?.dataset.wallpaperKind==='video')
   eq(await local.locator('img').count(),1);await local.locator('video').waitFor({state:'attached'})
   eq(await local.locator('video').evaluate(v=>v.muted&&v.loop&&v.playsInline),true)
   await p.waitForFunction(()=>{const v=document.querySelector('.nova-local-wallpaper video');return v&&v.currentTime>0.15&&getComputedStyle(v).visibility==='visible'},{},{timeout:8000});checks++
   if(process.env.NOVA_QA_SCREENSHOTS)await panel.screenshot({path:path.join(out,'wallpaper-video-'+width+'.png')})

   await p.emulateMedia({reducedMotion:'reduce'});await local.locator('video').waitFor({state:'detached'});eq(await local.locator('img').count(),1)
   if(process.env.NOVA_QA_IDLE_CANCEL==='1'){
    await p.evaluate(()=>{const request=window.requestIdleCallback,cancel=window.cancelIdleCallback;window.__novaIdle={request,cancel,callback:null,canceled:false};window.requestIdleCallback=cb=>{window.__novaIdle.callback=cb;return 9876};window.cancelIdleCallback=id=>{if(id===9876)window.__novaIdle.canceled=true;else cancel?.(id)}})
    await p.emulateMedia({reducedMotion:'no-preference'});await p.waitForFunction(()=>typeof window.__novaIdle.callback==='function');eq(await local.locator('video').count(),0);eq(await local.locator('img').count(),1)
    await p.emulateMedia({reducedMotion:'reduce'});await p.waitForFunction(()=>window.__novaIdle.canceled===true);checks++
    // Even a late delivered callback after cancellation cannot start playback.
    await p.evaluate(()=>window.__novaIdle.callback({didTimeout:true,timeRemaining:()=>0}));await p.waitForTimeout(250);eq(await local.locator('video').count(),0)
    await p.evaluate(()=>{window.requestIdleCallback=window.__novaIdle.request;window.cancelIdleCallback=window.__novaIdle.cancel;delete window.__novaIdle})
   }
   await p.emulateMedia({reducedMotion:'no-preference'});await local.locator('video').waitFor({state:'attached'})
   await p.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});await local.locator('video').waitFor({state:'detached'});eq(await local.locator('img').count(),1)
   await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});await local.locator('video').waitFor({state:'attached'})
   if(await p.evaluate(()=>Boolean(navigator.connection&&navigator.connection.dispatchEvent))){
    await p.evaluate(()=>{Object.defineProperty(navigator.connection,'saveData',{configurable:true,value:true});navigator.connection.dispatchEvent(new Event('change'))});await local.locator('video').waitFor({state:'detached'});eq(await local.locator('img').count(),1)
    await p.evaluate(()=>{delete navigator.connection.saveData;navigator.connection.dispatchEvent(new Event('change'))});await local.locator('video').waitFor({state:'attached'})
   }
   await p.getByRole('group',{name:'Efeitos visuais'}).getByRole('button',{name:/Desligados/}).click();await local.locator('video').waitFor({state:'detached'});eq(await local.locator('img').count(),1)
   if(process.env.NOVA_QA_RESOURCE_LIFECYCLE==='1'){
    const id=await p.evaluate(()=>window.__novaBlobProbe.documentId)
    await p.waitForFunction(()=>window.__novaBlobProbe.active.size===2)
    const before=await p.evaluate(()=>window.__novaBlobProbe.active.size)
    for(let cycle=0;cycle<3;cycle++){
     await p.getByRole('group',{name:'Efeitos visuais'}).getByRole('button',{name:/Normais/}).click()
     await local.locator('video').waitFor({state:'attached'})
     await p.waitForFunction(()=>window.__novaBlobProbe.active.size===3);checks++
     await p.getByRole('group',{name:'Efeitos visuais'}).getByRole('button',{name:/Desligados/}).click()
     await local.locator('video').waitFor({state:'detached'})
     await p.waitForFunction(()=>window.__novaBlobProbe.active.size===2);checks++
     await p.getByRole('link',{name:'Voltar ao arquivo'}).click();await p.waitForURL('**/explore')
     await p.waitForFunction(()=>window.__novaBlobProbe.active.size===1)
     eq(await p.evaluate(()=>window.__novaBlobProbe.documentId),id)
     await p.goBack();await panel.waitFor()
     await p.waitForFunction(()=>window.__novaBlobProbe.active.size===2)
     eq(await p.evaluate(()=>window.__novaBlobProbe.documentId),id)
    }
    eq(await p.evaluate(()=>window.__novaBlobProbe.active.size),before)
   }
   const other=await ctx.newPage();await other.goto(origin+'/settings/appearance');await other.locator('.nova-local-wallpaper').waitFor();eq(await other.locator('.nova-local-wallpaper video').count(),0);await p.bringToFront()
   await panel.getByRole('button',{name:'Excluir mídia local'}).click();await panel.getByRole('status').filter({hasText:'Mídia excluída'}).waitFor();await local.waitFor({state:'detached'});eq(await p.locator('html').getAttribute('data-nova-background'),'default')
   if(process.env.NOVA_QA_RESOURCE_LIFECYCLE==='1'){await p.waitForFunction(()=>window.__novaBlobProbe.active.size===0);checks++}
   await other.locator('.nova-local-wallpaper').waitFor({state:'detached'});await other.locator('.nova-wallpaper-settings').getByRole('button',{name:'Excluir mídia local'}).waitFor({state:'detached'});checks++;await other.close()
   await p.reload();await p.waitForTimeout(250);eq(await local.count(),0);eq(uploads,0);eq(external,0)
   await ctx.close()
  }
  const blocked=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'})
  await blocked.addInitScript(()=>{indexedDB.open=()=>{throw Error('QA blocked')}})
  const p=await blocked.newPage();await p.goto(origin+'/settings/appearance');const panel=p.locator('.nova-wallpaper-settings');await panel.getByRole('status').filter({hasText:'não permite armazenamento'}).waitFor()
  await panel.getByLabel('Escolher imagem ou vídeo').setInputFiles(path.join(fixture,'picture.png'));await panel.getByRole('status').filter({hasText:'QA blocked'}).waitFor();eq(await p.locator('.nova-local-wallpaper').count(),0)
  await blocked.close()
  console.log('Nova local wallpaper assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close();rmSync(fixture,{recursive:true,force:true})}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
