const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..'),axe=require('axe-core')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
let checks=0,writes=[],external=[]
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 if(req.method==='OPTIONS'){res.end('{}');return}
 if(p.endsWith('/project_support_config')){res.end('{"enabled":false}');return}
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags')){res.end('{}');return}
 if(!['GET','HEAD'].includes(req.method))writes.push(p)
 res.end('[]')
})
async function main(){
 let browser,app
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(w,theme){
   const c=await browser.newContext({viewport:{width:w,height:900},deviceScaleFactor:w<500?2:1,serviceWorkers:'block',reducedMotion:'reduce'})
   await c.addInitScript(value=>localStorage.setItem('archiveNovaTheme',value),theme)
   await c.route('**/*',r=>{const p=new URL(r.request().url()).origin;if(![origin,db].includes(p)){external.push(p);return r.abort()}return r.continue()})
   const p=await c.newPage()
   return {c,p}
  }
  if(process.env.NOVA_QA_FLAG_OFF==='1'){
   const {c,p}=await open(390,'dark');const response=await p.goto(origin+'/monetization-preview');eq(response.status(),404);eq(await p.locator('.nova-money-page').count(),0);await p.goto(origin+'/support');await p.getByRole('heading',{name:'O apoio ao projeto ainda não foi configurado.'}).waitFor();eq(await p.getByRole('link',{name:'Abrir prévia beta'}).count(),0);await c.close();return
  }
  for(const [w,theme] of [[320,'light'],[390,'dark'],[768,'dark'],[1366,'light']]){
   const {c,p}=await open(w,theme);await p.goto(origin+'/support');await p.getByRole('link',{name:'Abrir prévia beta'}).waitFor();await p.getByRole('link',{name:'Abrir prévia beta'}).click();await p.locator('.nova-money-page').waitFor()
   await p.waitForFunction(v=>document.documentElement.dataset.theme===v,theme)
   const main=p.locator('.nova-money-page'),summary=p.locator('.nova-money-summary'),input=p.getByLabel('Outro valor (R$)',{exact:true})
   const count=async()=>{eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);eq(await main.locator('input[type=password],input[autocomplete^=cc-],form[action],iframe').count(),0)}
   const audit=async()=>{await p.addScriptTag({content:axe.source});const result=await p.evaluate(async()=>await axe.run('.nova-money-page',{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']}));assert.equal(result.violations.length,0,JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))));checks++}
   const photo=async(name,selector)=>{if(process.env.NOVA_QA_SCREENSHOTS){require('node:fs').mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});if(selector)await p.locator(selector).evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));else await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/'+name+'-'+w+'.png'})}}
   await count();if(w<=390){eq(await p.locator('.nova-money-nav').evaluate(el=>el.getBoundingClientRect().bottom<570),true);eq(await p.locator('.nova-money-nav button').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().height>=44)),true)}eq(await summary.getByRole('heading',{name:'R$ 5,00'}).count(),1);await p.getByRole('button',{name:'Autor fictício',exact:true}).click();await p.getByRole('button',{name:'R$ 10,00',exact:true}).click();await p.getByRole('checkbox',{name:/Simular distintivo/}).check();eq(await summary.getByRole('heading',{name:'R$ 10,00'}).count(),1);eq(await summary.getByText('Apoiador · demonstração',{exact:false}).count(),1)
   for(const value of ['','0,99','1000,01','1e2','-5','5,001','12.34.5']){await input.fill(value);eq(await p.getByRole('button',{name:'Simular apoio'}).isDisabled(),true)}
   await input.fill('12,34');eq(await summary.getByRole('heading',{name:'R$ 12,34'}).count(),1);const before=writes.length,ext=external.length
   await p.getByRole('button',{name:'Simular apoio'}).click();await summary.getByText('Nenhum valor foi cobrado',{exact:false}).waitFor();eq(await p.getByRole('button',{name:'Simulação concluída'}).isDisabled(),true);await audit();if(w===390||w===1366){await photo('patron');await photo('patron-summary','.nova-money-summary')}
   await p.locator('.nova-money-nav').getByRole('button',{name:/Nova Partners/}).click();await p.getByText('PUBLICIDADE · EXEMPLO FICTÍCIO',{exact:true}).waitFor();await p.getByRole('button',{name:'Feed',exact:true}).click();eq(await main.getByText('Posição ilustrativa: Feed',{exact:true}).count(),1);await p.getByRole('button',{name:'Fora do texto',exact:true}).click();eq(await main.getByText('Posição ilustrativa: Fora do texto',{exact:true}).count(),1);eq(await main.getByRole('link',{name:/comprar/i}).count(),0);await count();await audit();if(w===390||w===1366){await photo('partners');await photo('partners-card','.nova-money-sponsor')}
   await p.locator('.nova-money-nav').getByRole('button',{name:/Vitrine/}).click();eq(await main.locator('.nova-money-book-card').count(),3);eq(await main.getByRole('button',{name:'Como seria uma compra?'}).count(),0);await main.getByRole('button',{name:'Ler primeiro capítulo grátis'}).click();eq(await main.getByRole('heading',{name:'1. Uma carta sem selo'}).count(),1)
   await main.locator('.nova-money-book-card').filter({hasText:'O Jardim da Meia-noite'}).click();eq(await main.getByRole('heading',{name:'1. Uma carta sem selo'}).count(),0);await main.getByRole('button',{name:'Ler primeiro capítulo grátis'}).click();eq(await main.getByRole('heading',{name:'1. O primeiro portão'}).count(),1);await main.getByRole('button',{name:'Como seria uma compra?'}).click();eq(await main.getByText('Compra indisponível nesta prévia.',{exact:true}).count(),1);await main.getByRole('button',{name:'Venda opcional · beta'}).click();eq(await main.getByRole('button',{name:'Prévia da escolha'}).isDisabled(),true);await main.getByRole('checkbox',{name:/Neste exemplo/}).check();await main.getByLabel('Preço ilustrativo (R$)').fill('25,00');eq(await main.getByRole('button',{name:'Prévia da escolha'}).isEnabled(),true);await main.getByRole('button',{name:'Prévia da escolha'}).click();eq(await main.getByText('Nenhuma publicação real foi realizada.',{exact:false}).count(),1);await count();await audit();if(w===390||w===1366){await photo('vitrine');await photo('vitrine-books','.nova-money-store');await photo('vitrine-author','.nova-money-author')}
   eq(writes.length,before);eq(external.length,ext);eq(await p.evaluate(()=>Object.keys(localStorage).some(k=>/monetization|patron|partners|payment|receipt/i.test(k))),false)
   await p.reload();await p.locator('.nova-money-page').waitFor();eq(await p.getByRole('button',{name:'Simular apoio'}).count(),1);eq(await p.getByLabel('Outro valor (R$)',{exact:true}).inputValue(),'5,00')
   await c.close()
  }
 }finally{await browser?.close();app?.kill();stub.close();console.log('Monetization preview isolated browser assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
