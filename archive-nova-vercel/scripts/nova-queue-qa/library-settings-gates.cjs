const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',viewer='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',group='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',other='cccccccc-cccc-4ccc-accc-cccccccccccc'
const user={id:viewer,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:viewer,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let owner=viewer,checks=0,mutations=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){if(!req.headers.authorization?.includes(token)){res.statusCode=401;res.end('{"message":"No QA account"}');return}res.end(JSON.stringify(user));return}
 if(p.endsWith('/notification_preferences')){if(req.method==='POST')mutations++;res.end(JSON.stringify({kudos:true,follows:true,email_digest:'OFF'}));return}
 if(p.endsWith('/my_series_and_collections')){res.end('{"series":[],"collections":[]}');return}
 if(p.endsWith('/my_library')){res.end('{"shelves":[]}');return}
 if(p.endsWith('/get_series')){res.end(JSON.stringify({series:{id:group,owner_id:owner,title:'Série fictícia',visibility:'PUBLIC'},works:[]}));return}
 if(p.endsWith('/update_series_info')){mutations++;res.end('null');return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [320,390,1366]){
   for(const auth of [false,true]){
    const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'})
    if(auth)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
    await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
    const page=await ctx.newPage()
    await page.goto(origin+'/settings/notifications')
    if(auth){await page.getByRole('button',{name:'Salvar preferências'}).waitFor();const before=mutations;await page.getByRole('button',{name:'Salvar preferências'}).click();await page.getByText('Preferências salvas.').waitFor();eq(mutations,before+1)}
    else{await page.getByRole('heading',{name:'Entre para editar suas notificações.'}).waitFor();eq(await page.getByRole('button',{name:'Salvar preferências'}).count(),0)}
    eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    await page.goto(origin+'/dashboard/library')
    if(auth){await page.getByRole('heading',{name:'Nova série'}).waitFor();eq(await page.getByRole('button',{name:'Criar',exact:true}).count(),3)}
    else{await page.getByRole('heading',{name:'Entre para organizar sua biblioteca.'}).waitFor();eq(await page.getByRole('button',{name:'Criar',exact:true}).count(),0)}
    eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    owner=viewer;await page.goto(origin+'/dashboard/library/series/'+group)
    if(auth){await page.getByRole('heading',{name:'Série fictícia'}).waitFor();eq(await page.getByRole('button',{name:'Salvar alterações'}).count(),1);owner=other;await page.reload();await page.getByRole('heading',{name:'Não foi possível abrir este item.'}).waitFor();eq(await page.getByRole('button',{name:'Salvar alterações'}).count(),0)}
    else{await page.getByRole('heading',{name:'Entre para gerenciar este item.'}).waitFor();eq(await page.getByRole('button',{name:'Salvar alterações'}).count(),0)}
    eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    await ctx.close()
   }
  }
  console.log('Library and settings role/viewport mock assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
