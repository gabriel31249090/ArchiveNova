const {chromium}=require('playwright'),{spawn}=require('child_process'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3102'
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
;(async()=>{
 let browser,checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++}
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:844}})
   let scripts=0,polls=0,tokens=0
   await page.route('https://example.supabase.co/**',r=>r.fulfill({status:200,contentType:'application/json',body:'[]'}))
   // A purely local simulated widget; no request to Cloudflare and no live CAPTCHA solving.
   await page.route('https://challenges.cloudflare.com/**',r=>{scripts++;return r.fulfill({status:200,contentType:'application/javascript',body:`window.turnstile={render(el,opt){const b=document.createElement('button');b.type='button';b.textContent='QA fixture validation';b.onclick=()=>opt.callback('synthetic-token-only');el.append(b);return 'qa'},remove(){}}`})})
   await page.route('**/api/nova-queue',r=>{
    polls++;const body=r.request().postDataJSON();if(body.challenge==='synthetic-token-only'){tokens++;return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({state:'waiting',position:4})})}
    return r.fulfill({status:403,contentType:'application/json',body:JSON.stringify({state:'challenge_required'})})
   })
   await page.goto(origin+'/explore?auth=register');const dialog=page.locator('dialog.auth-dialog');await dialog.waitFor({timeout:12000})
   eq(scripts,0);eq(polls,0)
   await dialog.locator('input[name=username]').fill('qa_only');await dialog.locator('input[name=email]').fill('qa@example.invalid');await dialog.locator('input[name=password]').fill('synthetic-fixture-password');await dialog.locator('input[name=acceptedTerms]').check()
   const submit=dialog.locator('button[type=submit]');await submit.click()
   const fake=dialog.getByRole('button',{name:'QA fixture validation'});await fake.waitFor();eq(scripts,1);eq(polls,1);eq(await submit.isDisabled(),true)
   await fake.click();eq(await submit.isEnabled(),true);await submit.click();await dialog.getByText('Posição na fila de cadastro: 4.',{exact:false}).waitFor();eq(tokens,1);eq(polls,2)
   eq(await page.evaluate(()=>[...Object.values(sessionStorage),...Object.values(localStorage)].every(v=>!v.includes('synthetic-token-only')&&!v.includes('synthetic-fixture-password'))),true)
   await dialog.getByRole('button',{name:'Cancelar espera'}).click();await page.close()
  }
  console.log('Turnstile mock widget UI checks:',checks)
 }finally{await browser?.close();app.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
