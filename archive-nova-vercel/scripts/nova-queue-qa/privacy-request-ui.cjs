const {chromium}=require('playwright')
const {spawn}=require('child_process')
const assert=require('node:assert/strict')
const root=require('node:path').resolve(__dirname,'../..')
const port=3109,origin='http://127.0.0.1:'+port
async function start(enabled){
 const p=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_PRIVACY_REQUESTS_ENABLED:String(enabled)},stdio:'ignore'})
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)return p}catch{}await new Promise(r=>setTimeout(r,250))}
 p.kill();throw Error('start timeout')
}
async function stop(p){p.kill();await new Promise(r=>p.once('exit',r))}
;(async()=>{
 let app=await start(false),browser,checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++}
 try{
  eq((await fetch(origin+'/settings/privacy')).status,404)
  await stop(app);app=await start(true)
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:844}})
   let state='none',calls=0
   await page.route('http://127.0.0.1:3101/**',r=>r.fulfill({status:200,contentType:'application/json',body:'[]'}))
   await page.route('**/api/nova-account-request',async r=>{
    if(r.request().method()==='POST'){calls++;const b=r.request().postDataJSON();eq(b.confirmed,true);state=b.action==='request'?'requested':'canceled'}
    await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({state})})
   })
   await page.goto(origin+'/settings/privacy')
   await page.getByText('Nenhuma solicitação ativa.').waitFor()
   const check=page.getByRole('checkbox');const send=page.getByRole('button',{name:'Enviar solicitação'})
   eq(await send.isDisabled(),true);eq(calls,0)
   await check.check();await send.click();await page.getByText('Solicitação registrada, aguardando análise.').waitFor()
   const cancel=page.getByRole('button',{name:'Cancelar solicitação'});eq(await cancel.isDisabled(),true);eq(calls,1)
   await check.check();await cancel.click();await page.getByText('Solicitação cancelada.').waitFor();eq(calls,2)
   eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   await page.close()
  }
  console.log('Privacy request UI assertions:',checks)
 }finally{await browser?.close();await stop(app)}
})().catch(e=>{console.error(e);process.exitCode=1})
