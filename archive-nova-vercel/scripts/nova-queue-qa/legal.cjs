/** Local legal draft checks. No production data, external requests or real email. */
const engine=require('./browser-engine.cjs')
const {spawn}=require('node:child_process')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve(__dirname,'../..'),port=3103,origin='http://127.0.0.1:'+port
async function start(preview,contact){
 const p=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_LEGAL_DRAFT_PREVIEW:String(preview),NOVA_LEGAL_CONTACT_EMAIL:contact},stdio:'ignore'})
 for(let i=0;i<60;i++){try{if((await fetch(origin+'/legal')).status>=200)return p}catch{}await new Promise(r=>setTimeout(r,250))}
 p.kill();throw Error('start timeout')
}
async function stop(p){if(p.exitCode!==null)return;p.kill();await new Promise(r=>p.once('exit',r))}
;(async()=>{
 let app=await start(false,'privacy-qa@example.invalid'),browser,fixture
 let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
 const dir=process.env.NOVA_QA_SCREENSHOTS;if(dir)fs.mkdirSync(dir,{recursive:true})
 try{
  eq((await fetch(origin+'/legal')).status,404)
  await stop(app);app=await start(true,'privacy-qa@example.invalid')
  const response=await fetch(origin+'/legal');eq(response.status,200);eq((await response.text()).includes('Draft for review'),true)
  fixture=await engine.fixture(port);browser=await engine.launch()
  const ids=['termos','privacidade','conteudo','seguranca','menores','cookies','conta','comercio','legal-help']
  for(const width of [320,390,768,1366])for(const theme of ['light','dark']){
   const ctx=await browser.newContext({...fixture.context,viewport:{width,height:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
   await ctx.addInitScript(t=>{localStorage.setItem('archiveNovaTheme',t);if(!localStorage.getItem('archive-nova:ui-locale:v1'))localStorage.setItem('archive-nova:ui-locale:v1','en')},theme)
   const page=await ctx.newPage();let acceptRequests=0;const errors=[],external=[]
   page.on('pageerror',e=>errors.push(e.message))
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname==='/api/nova-legal')acceptRequests++;if(u.origin===fixture.origin)return r.continue();if(u.hostname!=='127.0.0.1')external.push(u.origin);return r.abort()})
   await page.goto(fixture.origin+'/legal')
   await page.getByRole('heading',{name:'Terms of use',exact:true}).waitFor()
   eq(await page.locator('.nova-legal-card').count(),10)
   eq(await page.getByText('Draft for review',{exact:false}).isVisible(),true)
   eq(await page.getByRole('checkbox',{name:/I have read/}).isDisabled(),true)
   eq(await page.getByRole('button',{name:'Record acceptance'}).isDisabled(),true)
   eq(await page.locator('a[href="mailto:privacy-qa@example.invalid"]').count(),1)
   eq(await page.locator('.nova-legal-nav a').count(),9)
   for(const id of ids)eq(await page.locator('#'+id).count(),1)
   eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(dir)await page.screenshot({path:path.join(dir,'legal-en-'+width+'-'+theme+'.png')})
   await page.getByRole('link',{name:'Privacy and data rights'}).click()
   eq(new URL(page.url()).hash,'#privacidade')
   await page.getByRole('button',{name:'Português (Brasil)',exact:true}).click()
   await page.getByRole('heading',{name:'Termos de uso',exact:true}).waitFor()
   eq(await page.getByText('Minuta para revisão',{exact:false}).isVisible(),true)
   eq(await page.getByRole('checkbox',{name:/Li os termos/}).isDisabled(),true)
   eq(await page.getByRole('button',{name:'Registrar aceite'}).isDisabled(),true)
   eq(await page.getByRole('heading',{name:'Proteção por faixa etária'}).count(),1)
   eq(await page.getByRole('heading',{name:'Comércio e apoio futuros'}).count(),1)
   eq(await page.evaluate(()=>document.documentElement.lang),'pt-BR')
   eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(dir){await page.locator('h1').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dir,'legal-pt-'+width+'-'+theme+'.png')})}
   await page.reload();await page.getByRole('heading',{name:'Termos de uso',exact:true}).waitFor()
   eq(await page.getByRole('button',{name:'Português (Brasil)',exact:true}).getAttribute('aria-pressed'),'true')
   eq(acceptRequests,0);eq(errors.length,0);eq(external,[])
   await ctx.close();console.log(width,theme,'OK',checks)
  }
  await stop(app);app=await start(true,'invalid address\n')
  const missing=await fetch(origin+'/legal');eq(missing.status,200)
  const html=await missing.text();eq(html.includes('Public contact is not configured'),true);eq(html.includes('mailto:invalid'),false)
  console.log('PASS',checks,'legal draft assertions')
 }finally{await browser?.close();await fixture?.close();await stop(app)}
})().catch(e=>{console.error(e);process.exitCode=1})
