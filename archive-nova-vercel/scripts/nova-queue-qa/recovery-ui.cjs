const {chromium}=require('playwright')
const {spawn}=require('node:child_process')
const assert=require('node:assert/strict')
const root=require('node:path').resolve(__dirname,'../..')
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:3101',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',NEXT_PUBLIC_NOVA_RECOVERY_ENABLED:'true',NOVA_RECOVERY_ENABLED:'true',NOVA_RECOVERY_SECRET:'qa-synthetic-secret-32-bytes-minimum'},stdio:'inherit'})
;(async()=>{
 let browser,checks=0
 const check=x=>{assert.ok(x);checks++}
 try{
  for(let i=0;i<40;i++){try{if((await fetch('http://127.0.0.1:3102')).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport})
   const page=await ctx.newPage()
   let sends=0
   await page.route('http://127.0.0.1:3101/**',async route=>{
    const req=route.request()
    if(req.url().includes('/auth/v1/recover')&&req.method()==='POST'){
     sends++;check(req.postDataJSON().email==='synthetic@example.invalid')
     return route.fulfill({status:200,contentType:'application/json',body:'{}',headers:{'access-control-allow-origin':'*'}})
    }
    return route.fulfill({status:200,contentType:'application/json',body:'{}',headers:{'access-control-allow-origin':'*'}})
   })
   await page.goto('http://127.0.0.1:3102/auth/recover')
   check(await page.getByRole('heading',{name:'Recuperar senha'}).isVisible())
   check(await page.locator('input[name=email]').isVisible())
   check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
   await page.locator('input[name=email]').fill('synthetic@example.invalid')
   await page.getByRole('button',{name:'Enviar link de recuperação'}).click()
   await page.getByRole('status').getByText('Se houver uma conta elegível',{exact:false}).waitFor()
   check(sends===1)
   check(await page.getByRole('button',{name:'Enviar link de recuperação'}).isDisabled())
   check(await page.locator('input[name=email]').inputValue()==='')
   await page.goto('http://127.0.0.1:3102/auth/update-password')
   check(await page.getByRole('heading',{name:'Link de recuperação necessário'}).isVisible())
   check(await page.locator('input[name=password]').count()===0)
   if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'nova-recovery-'+viewport.width+'.png')})
   await ctx.close()
  }
  console.log('Recovery UI checks desktop + mobile:',checks)
 }finally{await browser?.close();app.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
