const {auditAccessibilityState}=require('./accessibility-state.cjs')
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',postId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',commentId='cccccccc-cccc-4ccc-accc-cccccccccccc'
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let posts=0,likes=0,comments=0,uploads=0,checks=0,mode='ok',liked=false,commentRows=[]
const eq=(a,b)=>{assert.equal(a,b);checks++},date=new Date().toISOString()
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p.endsWith('/community_post_feed')){res.end(JSON.stringify([{id:postId,author_id:owner,author_username:'qa',author_display_name:'Autor fictício',body:'Uma atualização de teste da comunidade.',visibility:'PUBLIC',comments_enabled:true,created_at:date,liked,likes_count:liked?1:0,comments_count:commentRows.length,poll_question:'Qual gênero você prefere?',poll_options:[{id:'1',text:'Fantasia',position:1,votes:0},{id:'2',text:'Mistério',position:2,votes:0}]}]));return}
 if(p.endsWith('/create_community_post')){posts++;await new Promise(r=>setTimeout(r,300));if(mode==='limit'){res.statusCode=400;res.end('{"message":"RATE_LIMITED","code":"P0001"}');return}res.end(JSON.stringify(postId));return}
 if(p.endsWith('/toggle_post_like')){likes++;await new Promise(r=>setTimeout(r,250));liked=!liked;res.end(JSON.stringify(liked));return}
 if(p.endsWith('/post_comments')&&req.method==='POST'){comments++;let raw='';for await(const c of req)raw+=c;const body=JSON.parse(raw);await new Promise(r=>setTimeout(r,200));commentRows=[{id:commentId,user_id:owner,body:body.body,created_at:date}];res.statusCode=201;res.end('null');return}
 if(p.endsWith('/post_comments')){res.end(JSON.stringify(commentRows));return}
 if(p.endsWith('/profiles')){res.end(JSON.stringify(new URL(req.url,db).searchParams.get('id')?.startsWith('in.')?[{id:owner,username:'qa',display_name:'Autor fictício'}]:{id:owner,username:'qa',display_name:'Autor fictício',role:'USER'}));return}
 if(p.startsWith('/storage/v1/object/')){uploads++;res.end('{}');return}
 res.end('[]')
})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [320,390,430,1366]){
   posts=likes=comments=uploads=0;mode='ok';liked=false;commentRows=[]
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const page=await ctx.newPage();await page.goto(origin+'/posts')
   const form=page.locator('.post-composer');await form.waitFor();const submit=form.getByRole('button',{name:'Publicar',exact:true})
   await form.getByRole('button',{name:'Enquete'}).click();await form.getByLabel('Pergunta da enquete').fill('QA?')
   await form.getByLabel('Opção 1').fill('Mesmo');await form.getByLabel('Opção 2').fill(' mesmo ')
   await submit.click();await page.getByText('As opções da enquete precisam ser diferentes.').waitFor();eq(posts,0)
   await form.getByLabel('Opção 2').fill('Outra');mode='limit';await submit.click()
   await page.getByText('Limite temporário de publicações.',{exact:false}).waitFor();eq(posts,1);eq(await form.getByLabel('Opção 2').inputValue(),'Outra')
   mode='ok';await form.evaluate(el=>{el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
   await page.getByText('Post publicado.',{exact:true}).waitFor();eq(posts,2)
   const post=page.locator('.community-post');await post.waitFor()
   const like=post.getByRole('button',{name:'Curtir publicação'})
   await like.evaluate(el=>{el.click();el.click()});await page.waitForTimeout(500);eq(likes,1);eq(await like.getAttribute('aria-pressed'),'true')
   await like.click();await page.waitForTimeout(500);eq(likes,2);eq(await like.getAttribute('aria-pressed'),'false')
   await post.getByRole('button',{name:'Comentários da publicação'}).click()
   await post.getByLabel('Comentário da publicação').fill('Comentário fictício novo.')
   await post.locator('.post-comments-panel form').evaluate(el=>{el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
   await post.getByText('Comentário fictício novo.',{exact:true}).waitFor();eq(comments,1);eq(await post.getByRole('button',{name:'Comentários da publicação'}).getAttribute('aria-expanded'),'true')
   eq(await post.getByLabel('Comentário da publicação').inputValue(),'')
   eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   if(width<600){eq(await like.evaluate(el=>el.getBoundingClientRect().height>=44),true);eq(await post.getByLabel('Comentário da publicação').evaluate(el=>el.getBoundingClientRect().height>=44),true)}
   await auditAccessibilityState(page,'community-post-expanded')
   if(process.env.NOVA_QA_SCREENSHOTS){await post.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/community-'+width+'.png'})}
   await form.getByLabel('Texto da publicação').fill('QA follower image')
   await form.getByLabel('Visibilidade da publicação').selectOption('FOLLOWERS')
   const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64')
   await form.locator('input[type=file]').setInputFiles({name:'test.png',mimeType:'image/png',buffer:png})
   await submit.click();await page.getByText('Imagens para seguidores aguardam a ativação',{exact:false}).waitFor();eq(uploads,0);eq(posts,2)
   await ctx.close()
  }
  console.log('Community browser assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
