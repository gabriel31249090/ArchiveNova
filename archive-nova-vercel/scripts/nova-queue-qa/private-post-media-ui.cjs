const {chromium}=require('playwright'),{spawn}=require('child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3102',db='http://127.0.0.1:3101',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',postId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64')
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',session_id:postId,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let uploaded=[],published=null,checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const path=new URL(req.url,db).pathname;res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,DELETE');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(path==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(path==='/rest/v1/rpc/community_post_feed'){res.end(JSON.stringify(published?[{id:postId,author_id:owner,author_username:'qa',author_display_name:'QA',body:published.post_body,image_urls:published.post_images,visibility:published.post_visibility,comments_enabled:true,created_at:new Date().toISOString()}]:[]));return}
 if(path.startsWith('/storage/v1/object/')){let n=0;for await(const c of req)n+=c.length;uploaded.push({path,n});res.end(JSON.stringify({Key:path.split('/object/')[1]}));return}
 if(path==='/rest/v1/rpc/create_community_post'){let raw='';for await(const c of req)raw+=c;published=JSON.parse(raw);res.end(JSON.stringify(postId));return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3101,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3102'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [390,1280]){
   uploaded=[];published=null
   const ctx=await browser.newContext({viewport:{width,height:844}})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   const page=await ctx.newPage()
   await page.route('**/api/post-media/**',r=>r.fulfill({status:200,contentType:'image/png',body:png}))
   await page.goto(origin+'/posts');const form=page.locator('form.post-composer');await form.waitFor({timeout:15000})
   await form.locator('textarea').fill('QA followers post')
   await form.locator('select').selectOption('FOLLOWERS')
   await form.locator('input[type=file]').setInputFiles({name:'test.png',mimeType:'image/png',buffer:png})
   eq(await form.getByAltText('Prévia da imagem do post').count(),1)
   await form.getByRole('button',{name:'Publicar',exact:true}).click()
   await page.getByText('Post publicado.',{exact:true}).waitFor()
   eq(uploaded.length,1);eq(uploaded[0].path.startsWith('/storage/v1/object/post-media-private/'+owner+'/'),true)
   eq(uploaded[0].n>0,true);eq(published.post_visibility,'FOLLOWERS');eq(published.post_images.length,1)
   eq(/^\/api\/post-media\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/.test(published.post_images[0]),true)
   await page.getByAltText('Imagem 1 do post').waitFor()
   eq(await page.getByAltText('Imagem 1 do post').getAttribute('src'),published.post_images[0])
   await ctx.close()
  }
  console.log('Private post media browser assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
