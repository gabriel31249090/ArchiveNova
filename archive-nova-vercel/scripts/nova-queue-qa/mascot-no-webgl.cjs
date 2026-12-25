/** Local browser fixture for devices whose graphics layer cannot start. */
const {spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),path=require('node:path'),{chromium}=require('playwright')
const root=path.resolve(__dirname,'../..'),origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
const stub=createServer((req,res)=>{res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('content-type','application/json');if(req.url.includes('/auth/v1/user')){res.statusCode=401;return res.end('{}')}res.end('[]')})
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++}
;(async()=>{let app,browser
 try{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),args:['--disable-webgl']})
 for(const width of [320,390,1366])for(const theme of ['light','dark']){
  const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',colorScheme:theme})
  try{
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   let modelRequests=0,errors=[]
   const p=await ctx.newPage()
   p.on('request',r=>{if(new URL(r.url()).pathname.endsWith('/mascot.glb'))modelRequests++})
   p.on('pageerror',e=>errors.push(e.message))
   await p.goto(origin+'/mascot')
   const open=p.getByRole('button',{name:'Carregar modelo 3D'}),close=p.getByRole('button',{name:'Voltar à imagem leve'}),poster=p.locator('.nova-mascot-stage img'),notice=p.getByText('O visualizador 3D não está disponível neste dispositivo.',{exact:false})
   await open.waitFor();eq(await poster.isVisible(),true);eq(modelRequests,0)
   for(let attempt=0;attempt<2;attempt++){
    await open.click();await notice.waitFor();eq(await poster.isVisible(),true);eq(await p.locator('model-viewer').count(),0);eq(await p.locator('.nova-mascot-clip-picker').count(),0);eq(modelRequests,0)
    await close.click();await open.waitFor();eq(await poster.isVisible(),true);eq(await notice.count(),0)
   }
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);eq(errors.length,0)
  }finally{await ctx.close()}
 }
 console.log('No WebGL browser assertions:',checks)
 }finally{await browser?.close();app?.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
