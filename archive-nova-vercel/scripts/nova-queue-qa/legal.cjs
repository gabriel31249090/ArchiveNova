const engine=require('./browser-engine.cjs')
const {spawn}=require('child_process')
const assert=require('node:assert/strict')
const root=require('node:path').resolve(__dirname,'../..')
const port=3103, origin='http://127.0.0.1:'+port
async function start(preview){
 const p=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_LEGAL_DRAFT_PREVIEW:String(preview),NOVA_LEGAL_CONTACT_EMAIL:'privacy-qa@example.invalid'},stdio:'inherit'})
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)return p}catch{}await new Promise(r=>setTimeout(r,250))}
 p.kill();throw Error('start timeout')
}
async function stop(p){p.kill();await new Promise(r=>p.once('exit',r))}
;(async()=>{
 let app=await start(false),browser,fixture
 let checks=0;const yes=x=>{assert.ok(x);checks++}
 try{
  yes((await fetch(origin+'/legal')).status===404)
  await stop(app);app=await start(true)
  yes((await fetch(origin+'/legal')).status===200)
  fixture=await engine.fixture(port)
  browser=await engine.launch()
  for(const size of [{width:1280,height:800},{width:390,height:844}]){
    const page=await browser.newPage({...fixture.context,viewport:size})
    await page.route('**/*',r=>new URL(r.request().url()).origin===fixture.origin?r.continue():r.abort())
    await page.goto(fixture.origin+'/legal')
    yes(await page.getByText('Minuta para revisão', {exact:false}).isVisible())
    yes(await page.locator('section.nova-legal-card').count()===7)
    yes(await page.getByRole('checkbox',{name:/Li os termos/}).isDisabled())
    yes(await page.getByRole('button',{name:'Registrar aceite'}).isDisabled())
    yes(await page.locator('a[href="mailto:privacy-qa@example.invalid"]').isVisible())
    yes(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    if(process.env.NOVA_QA_SCREENSHOTS)await page.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,engine.name+'-nova-legal-'+size.width+'.png')})
    await page.close()
  }
  console.log(engine.name+' legal preview checks:',checks)
 }finally{await browser?.close();await fixture?.close();await stop(app)}
})().catch(e=>{console.error(e);process.exitCode=1})
