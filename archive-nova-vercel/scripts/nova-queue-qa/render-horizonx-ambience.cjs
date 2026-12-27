/** Render locally licensed Drop art into light static WebP backgrounds. No network outside loopback. */
const {chromium}=require('playwright'),{createServer}=require('node:http'),fs=require('node:fs'),path=require('node:path'),sharp=require('sharp')
const root=path.resolve(__dirname,'../..'),source=path.join(root,'components/horizonx-drops'),three=path.join(root,'node_modules/three/build'),output=path.join(root,'public/nova-ambience'),port=3638,origin='http://127.0.0.1:'+port
const scenes=[
 {name:'plasma-orb',file:'plasma-orb.engine.js',make:'buildPlasmaOrb',prefix:'pob',config:{size:.78,background:'#100d1c',center:'#fff2e6',glass:'#291c37',rim:'#cf9bd2',plasma:'#a77fca',accent:'#ffe0ae',energy:.36,swirl:.18,glow:.64,detail:'balanced',speed:.45,animate:false,interactive:false}},
 {name:'ember-eclipse',file:'ember-eclipse.engine.js',make:'buildEmberEclipse',prefix:'eec',config:{size:.31,background:'#100d1c',disc:'#23182c',flames:.85,embers:.4,ripples:.2,animate:false,interactive:false}},
 {name:'ember-sun',file:'ember-sun.engine.js',make:'buildEmberSun',prefix:'esn',config:{size:.28,background:'#1d120f',core:'#f7bd7c',flames:.72,embers:.3,ripples:.15,animate:false,interactive:false}},
 {name:'opal-loop',file:'opal-loop.engine.js',make:'buildOpalLoop',prefix:'opal',config:{scale:1,color:'#d5ebf2',roughness:.19,transmission:.75,iridescence:.82,exposure:1,tilt:.32,speed:0,animate:false}},
 {name:'elastic-mesh',file:'elastic-mesh.engine.js',make:'createElasticMesh',prefix:'elm',config:{image:'',borderRadius:0,color1:'#2b3153',color2:'#9d6ca4',highlight:'#ffe3d5',showGrid:true,gridDensity:16,gridOpacity:.10,gridColor:'#ffffff',stiffness:.05,damping:.2,grabRadius:.6,pull:.4,wobble:0,tilt:10,shading:.5,resolution:32,interaction:'hover',enabled:false}}
]
const allowed=new Map(scenes.map(s=>['/'+s.file,path.join(source,s.file)]))
for(const n of ['three.module.js','three.core.js'])allowed.set('/'+n,path.join(three,n))
const server=createServer((req,res)=>{
 const p=new URL(req.url,origin).pathname
 if(allowed.has(p)){res.setHeader('Content-Type','text/javascript');return fs.createReadStream(allowed.get(p)).pipe(res)}
 if(p!=='/'){res.statusCode=404;return res.end()}
 const s=scenes.find(v=>v.name===new URL(req.url,origin).searchParams.get('scene'))
 if(!s){res.statusCode=404;return res.end()}
 res.setHeader('Content-Type','text/html')
 res.end('<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#100d1c}#stage{position:relative;width:640px;height:400px;overflow:hidden;background:'+ (s.config.background||'#111421')+'}#stage>div{position:absolute;inset:0}canvas{display:block;width:100%;height:100%}span{display:none}</style><script type="importmap">{"imports":{"three":"/three.module.js"}}</script><div id="stage">'+(s.prefix==='opal'?'<canvas class="opal-canvas"></canvas>':s.prefix==='elm'?'':'<div class="'+s.prefix+'-stage"></div>')+'<span class="'+s.prefix+'-status"></span></div><script type="module">import { '+s.make+' as build } from "/'+s.file+'";try { const h=build(document.querySelector("#stage"),'+JSON.stringify(s.config)+'); await h.ready; window.renderReady=true; }catch(e){window.renderError=String(e)}</script>')
})
;(async()=>{let browser;try{
 fs.mkdirSync(output,{recursive:true});await new Promise(ok=>server.listen(port,'127.0.0.1',ok))
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
 for(const s of scenes){const ctx=await browser.newContext({viewport:{width:640,height:400},reducedMotion:'reduce',deviceScaleFactor:1,serviceWorkers:'block'});await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());const p=await ctx.newPage();p.on('pageerror',e=>console.log('pageerror',s.name,e.message))
 try{await p.goto(origin+'/?scene='+s.name);await p.waitForFunction(()=>window.renderReady||window.renderError,{},{timeout:12000});if(await p.evaluate(()=>window.renderError))throw Error(await p.evaluate(()=>window.renderError));await p.locator('canvas').waitFor({timeout:4000});await p.waitForTimeout(400)
 const png=await p.locator('#stage').screenshot();const target=path.join(output,s.name+'.webp');await sharp(png).webp({quality:76}).toFile(target);console.log(s.name,fs.statSync(target).size,'bytes')
 }catch(e){console.log('SKIP',s.name,e.message)}finally{await ctx.close()}}
 }finally{await browser?.close();server.closeAllConnections();server.close()}})().catch(e=>{console.error(e);process.exitCode=1})
