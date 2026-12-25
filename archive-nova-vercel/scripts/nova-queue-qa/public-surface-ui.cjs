const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..'),path=require('node:path')
const backend='http://127.0.0.1:3119',base='http://127.0.0.1:3108'
const pages={
 '/':/Archive Nova|histórias/i,
 '/explore':/Encontre (sua próxima história|exatamente o que quer)/i,
 '/posts':/Posts do Archive Nova/i,
 '/feed':/Seu próximo arquivo favorito/i,
 '/classics':/Livros que sobreviveram ao tempo/i,
 '/trust':/Triagem automática/i,
 '/faq':/Perguntas frequentes/i,
 '/offline':/Você está sem conexão/i,
 '/advertise':/Anúncios que parecem pertencer/i,
 '/library':/Sua biblioteca mora na sua conta/i,
 '/dashboard':/Seu espaço para/i,
}
function reply(url){
 if(url.pathname==='/auth/v1/user')return {status:401,data:{code:'session_not_found',message:'No QA account'}}
 if(url.pathname.endsWith('/platform_stats'))return {status:200,data:{works:0,users:0,fandoms:0,words:0}}
 return {status:200,data:[]}
}
const stub=createServer((req,res)=>{const r=reply(new URL(req.url,backend));res.writeHead(r.status,{'content-type':'application/json'});res.end(JSON.stringify(r.data))})
;(async()=>{
 let app,browser,fixture,checks=0
 const defects=[]
 const check=(x,label)=>{checks++;if(!x)defects.push(label)}
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3108'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<40;i++){try{if((await fetch(base)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3108);browser=await engine.launch()
  for(const theme of ['light','dark'])for(const width of [320,768,1366]){
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height:width<768?720:900},colorScheme:theme,reducedMotion:'reduce',hasTouch:width<1000,serviceWorkers:'block'})
   await engine.isolateMockNetwork(ctx)
   await ctx.addInitScript(t=>localStorage.setItem('archiveNovaTheme',t),theme)
   await ctx.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(url.origin===fixture.origin)return r.continue()
    if(url.hostname==='127.0.0.1'&&url.port==='3119'){
     const result=reply(url)
     return r.fulfill({status:r.request().method()==='OPTIONS'?200:result.status,headers:{'access-control-allow-origin':fixture.origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET, POST, OPTIONS'},contentType:'application/json',body:JSON.stringify(result.data)})
    }
    return r.abort()
   })
   const p=await ctx.newPage()
   let errors=[]
   p.on('pageerror',e=>errors.push(e.message.slice(0,200)))
   for(const [route,heading] of Object.entries(pages)){
    errors=[]
    const label=engine.name+'/'+theme+'/'+width+route
    try{
     const response=await p.goto(fixture.origin+route,{waitUntil:'domcontentloaded',timeout:12000})
     check(response?.status()===200,label+' HTTP')
     const h=p.getByRole('heading',{level:1,name:heading}).first()
     await h.waitFor({timeout:10000})
     check(await h.isVisible(),label+' heading')
     await p.waitForTimeout(250)
     const layout=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.right>innerWidth+4&&getComputedStyle(el).position!=='fixed'}).slice(0,6).map(el=>({tag:el.tagName,cls:typeof el.className==='string'?el.className.slice(0,100):'',right:Math.round(el.getBoundingClientRect().right)}))}))
     check(layout.scroll<=layout.width+1,label+' overflow '+JSON.stringify(layout))
     check(errors.length===0,label+' script errors '+JSON.stringify(errors))
     if(route==='/posts'){
      const group=p.getByRole('group',{name:'Ordenar publicações'}),tabs=group.getByRole('button')
      check(await tabs.count()===3,label+' 3 post sort choices')
      check(await group.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' post choices fit without horizontal scroll')
      await group.getByRole('button',{name:'Recentes'}).click()
      check(await group.getByRole('button',{name:'Recentes'}).getAttribute('aria-pressed')==='true',label+' recent selected')
      check(await group.getByRole('button',{name:'Para você'}).getAttribute('aria-pressed')==='false',label+' previous sort deselected')
     }
     if(route==='/explore'){
      const filters=p.getByRole('button',{name:/^Filtros/}),search=p.getByRole('searchbox',{name:'Buscar obras, autores, fandoms ou tags'}),panel=p.locator('#explore-v47-filter-panel')
      const write=p.locator('.novadrop-topbar').getByRole('link',{name:'Escrever'})
      for(const [control,name] of [[filters,'filters'],[search,'search'],[write,'write']]){
       const rect=await control.boundingBox()
       check(Boolean(rect&&rect.x>=0&&rect.x+rect.width<=width+1&&rect.width>0),label+' '+name+' fits')
      }
      if(width<=800){
       check(await panel.count()===0,label+' mobile filters initially collapsed')
       await filters.click();await panel.waitFor()
       check(await filters.getAttribute('aria-expanded')==='true',label+' filter expanded')
       await panel.getByLabel('Classificação').selectOption('TEEN')
       check(await panel.getByLabel('Classificação').inputValue()==='TEEN',label+' selected rating')
       await filters.click();await panel.waitFor({state:'detached'})
       await filters.click();await panel.waitFor()
       check(await panel.getByLabel('Classificação').inputValue()==='TEEN',label+' filter preserved')
       await filters.click()
       check(await filters.getAttribute('aria-expanded')==='false',label+' filter canceled')
       check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' no overflow after toggle')
      }
     }
     if(process.env.NOVA_QA_SCREENSHOTS&&width===320)await p.screenshot({path:path.join(process.env.NOVA_QA_SCREENSHOTS,[engine.name,theme,width,route==='/'?'home':route.slice(1)].join('-')+'.png')})
    }catch(e){defects.push(label+' '+e.message.slice(0,200))}
   }
   await ctx.close()
  }
  console.log(JSON.stringify({engine:engine.name,checks,defects}))
  if(defects.length)process.exitCode=1
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
