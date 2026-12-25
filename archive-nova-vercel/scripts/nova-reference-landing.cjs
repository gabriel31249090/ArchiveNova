/** Synthetic landing index QA. Network restricted to loopback and no production data. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const root=path.resolve(__dirname,'..'),origin='http://127.0.0.1:3358',db='http://127.0.0.1:3359'
const notice={title:'QA managed banner',body:'Neutral synthetic notice.',destination:'partners',enabled:true}
let checks=0
const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++}
const stub=createServer((req,res)=>{
  res.setHeader('Content-Type','application/json');res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS')
  if(req.method==='OPTIONS')return res.end()
  const p=new URL(req.url,db).pathname
  if(p.endsWith('/public_get_partner_notice'))return res.end(JSON.stringify(notice))
  return res.end('[]')
})
;(async()=>{
  await new Promise(ok=>stub.listen(3359,'127.0.0.1',ok))
  const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3358'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  let browser
  try{
    for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox']})
    const dir=process.env.NOVA_QA_SCREENSHOTS;if(dir)fs.mkdirSync(dir,{recursive:true})
    for(const width of [320,390,1366])for(const reduced of ['reduce','no-preference']){
      const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:reduced,serviceWorkers:'block'})
      await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
      const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message))
      await p.goto(origin);await p.locator('.landing-index-chapter').first().waitFor()
      eq(await p.locator('.landing-index-chapter').count(),3,'three group headings')
      eq(await p.locator('.landing-index-item').count(),8,'all eight existing features')
      eq((await p.locator('.landing-index-item').evaluateAll(els=>els.map(a=>a.getAttribute('href')).sort())),['/classics','/explore','/faq','/feed','/posts','/sac','/trust','/write'],'existing destinations')
      eq(await p.locator('.nova-partner-notice-link').getAttribute('href'),'/partners','managed banner preserved')
      eq(await p.locator('.landing-index-chapter h3').first().innerText(),'Discover stories','default English')
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no page overflow')
      await p.locator('.landing-index-item').first().focus();eq(await p.locator('.landing-index-item').first().evaluate(x=>x===document.activeElement),true,'keyboard focus')
      eq(await p.locator('.landing-index-item').first().evaluate(x=>x.getBoundingClientRect().height>=44),true,'touch target')
      if(reduced==='reduce')eq(await p.locator('.landing-index-arrow').first().evaluate(x=>parseFloat(getComputedStyle(x).transitionDuration)<.001), true,'reduced motion')
      await p.locator('.landing-index-chapter').first().scrollIntoViewIfNeeded()
      if(dir)await p.screenshot({path:path.join(dir,'index-en-'+width+'-'+reduced+'.png')})
      await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await p.getByRole('heading',{name:'Descubra histórias',exact:true}).waitFor()
      eq(await p.locator('.landing-index-chapter h3').first().innerText(),'Descubra histórias','Portuguese')
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no Portuguese overflow')
      await p.locator('.landing-index-chapter').first().scrollIntoViewIfNeeded()
      if(dir)await p.screenshot({path:path.join(dir,'index-pt-'+width+'-'+reduced+'.png')})
      eq(errors.length,0,'no browser errors')
      await ctx.close()
    }
    console.log('PASS',checks,'landing reference index assertions')
  }finally{await browser?.close();app.kill();stub.closeAllConnections();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
