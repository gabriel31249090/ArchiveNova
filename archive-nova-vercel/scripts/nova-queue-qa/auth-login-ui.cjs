const {chromium}=require('playwright')
const {spawn}=require('child_process')
const assert=require('node:assert/strict')
const root=require('node:path').resolve(__dirname,'../..')
const base='http://127.0.0.1:3102'
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit'})
;(async()=>{
 let browser,checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++}
 try{
  for(let i=0;i<40;i++){try{if((await fetch(base)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:844}})
   let code='invalid_credentials',status=400,attempts=0
   await page.clock.install()
   // All backend requests are intercepted; never send synthetic login to a real provider.
   await page.route((process.env.NOVA_QA_LOGIN_BACKEND||'http://127.0.0.1:3107')+'/**',async route=>{
     if(route.request().url().includes('/auth/v1/token')){attempts++;return route.fulfill({status,contentType:'application/json',body:JSON.stringify({code,error_code:code,msg:'PRIVATE_PROVIDER_DETAIL_QA'})})}
     return route.fulfill({status:200,contentType:'application/json',body:'[]'})
   })
   await page.goto(base+'/explore?auth=login',{waitUntil:'domcontentloaded'})
   const dialog=page.locator('dialog.auth-dialog');await dialog.waitFor({state:'visible',timeout:12000})
   const msg=dialog.locator('.form-error')
   for(const c of ['invalid_credentials','email_not_confirmed','user_not_found','over_request_rate_limit']){
    code=c;status=c==='over_request_rate_limit'?429:400
    await dialog.locator('input[name=email]').fill('qa@example.invalid')
    await dialog.locator('input[name=password]').fill('known-invalid-fixture')
    await dialog.locator('button[type=submit]').click()
    const expected=status===429?'Muitas tentativas de acesso. Aguarde um pouco e tente novamente.':'Não foi possível entrar com esses dados. Confira o e-mail e a senha ou use a recuperação de conta.'
    await page.waitForFunction(expected=>document.querySelector('dialog.auth-dialog .form-error')?.textContent===expected,expected)
    eq(await msg.innerText(),expected)
    eq(await dialog.getByText('PRIVATE_PROVIDER_DETAIL_QA',{exact:false}).count(),0)
   }
   eq(attempts,4)
   const button=dialog.locator('button[type=submit]')
   eq(await button.isDisabled(),true)
   // Keyboard/programmatic form submit also respects the in-memory guard.
   await dialog.locator('form.auth-form').evaluate(form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
   eq(attempts,4)
   await page.clock.fastForward(61000)
   await button.waitFor({state:'visible'})
   eq(await button.isEnabled(),true)
   status=500;code='server_error'
   await button.click()
   await page.waitForFunction(()=>document.querySelector('dialog.auth-dialog .form-error')?.textContent==='O acesso está temporariamente indisponível. Tente novamente mais tarde.')
   eq(await button.isDisabled(),true)
   eq(await dialog.locator('input[name=password]').inputValue(),'known-invalid-fixture')
   eq(await dialog.getByText('PRIVATE_PROVIDER_DETAIL_QA',{exact:false}).count(),0)
   eq(attempts,5)
   await page.clock.fastForward(11000)
   eq(await button.isEnabled(),true)
   eq(attempts,5)
   status=400;code='invalid_credentials'
   await button.click()
   await page.waitForFunction(()=>document.querySelector('dialog.auth-dialog .form-error')?.textContent?.startsWith('Não foi possível entrar'))
   eq(await button.isEnabled(),true)
   eq(attempts,6)
   await page.close()
  }
  console.log('Login UI generic/limit assertions:',checks)
 }finally{await browser?.close();app.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
