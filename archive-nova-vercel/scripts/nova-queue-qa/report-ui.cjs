const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3104',db='http://127.0.0.1:3105',viewer='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',id='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',chapter='cccccccc-cccc-4ccc-accc-cccccccccccc',author='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id:viewer,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:viewer,aud:'authenticated',role:'authenticated',session_id:id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const work={id,creator_id:author,title:'QA story',summary:'QA story summary',visibility:'PUBLIC',status:'ONGOING',rating:'GENERAL',published_at:'2026-01-01',author_username:'qa_author',author_display_name:'QA Author',fandoms:[],tags:[],series:[]}
const payload={work,chapters:[{id:chapter,work_id:id,chapter_number:1,title:'QA chapter',content:'<p>Fictional QA text</p>',status:'PUBLISHED',word_count:3}]}
let mode='rate',checks=0,requests=[]
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const path=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(path==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(path==='/rest/v1/rpc/get_work_detail'){res.end(JSON.stringify(payload));return}
 if(path==='/rest/v1/rpc/submit_report'){
  let raw='';for await (const chunk of req)raw+=chunk
  requests.push(JSON.parse(raw));await new Promise(r=>setTimeout(r,300))
  if(mode==='rate'){res.statusCode=400;res.end(JSON.stringify({message:'RATE_LIMITED',code:'P0001'}));return}
  res.end(JSON.stringify('eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee'));return
 }
 if(path==='/rest/v1/profiles'){res.end(JSON.stringify({username:'qa',display_name:'QA',role:'USER'}));return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3105,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3104'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [390,1280]){
   mode='rate';requests=[]
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const page=await ctx.newPage();await page.goto(origin+'/works/'+id)
   const report=page.getByRole('button',{name:'Denunciar',exact:true}), dialog=page.getByRole('dialog',{name:'Denunciar QA story'})
   await report.click();await dialog.waitFor()
   await dialog.getByLabel('Motivo').selectOption('SPAM');await dialog.getByLabel('Detalhes').fill('QA canceled draft')
   await dialog.getByRole('button',{name:'Cancelar'}).click();await dialog.waitFor({state:'hidden'});eq(requests.length,0)
   await report.click();await dialog.waitFor();eq(await dialog.getByLabel('Motivo').inputValue(),'HARASSMENT');eq(await dialog.getByLabel('Detalhes').inputValue(),'')
   await dialog.getByLabel('Motivo').selectOption('PLAGIARISM');await dialog.getByLabel('Detalhes').fill(' Fictional report ')
   await dialog.getByRole('button',{name:'Enviar denúncia'}).click()
   eq(await dialog.getByRole('button',{name:'Enviando…'}).isDisabled(),true)
   await dialog.getByRole('alert').waitFor();eq(await dialog.getByRole('alert').innerText(),'Limite de denúncias atingido. Tente novamente mais tarde.')
   eq(await dialog.getByLabel('Detalhes').inputValue(),' Fictional report ')
   eq(requests,[{target_work:id,target_comment:null,report_reason:'PLAGIARISM',report_details:'Fictional report'}])
   eq(await dialog.getByText('Relate apenas o necessário.',{exact:false}).isVisible(),true)
   if(process.env.QA_REPORT_SCREENSHOTS)await page.screenshot({path:process.env.QA_REPORT_SCREENSHOTS+'/report-'+width+'.png'})
   mode='success';await dialog.getByRole('button',{name:'Enviar denúncia'}).click();await dialog.waitFor({state:'hidden'})
   eq(requests.length,2);eq(requests[0],requests[1])
   await report.click();await dialog.waitFor();eq(await dialog.getByLabel('Detalhes').inputValue(),'');eq(await dialog.getByRole('alert').count(),0)
   await ctx.close()
  }
  console.log('Report UI assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
