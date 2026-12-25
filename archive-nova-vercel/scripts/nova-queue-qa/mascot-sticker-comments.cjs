/** Local browser test; use only mocked Supabase auth/content, no production. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
const {auditAccessibilityState}=require('./accessibility-state.cjs')
const origin='http://127.0.0.1:3183',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',postId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const date=new Date().toISOString(),ids=['happy','heart','surprised','thinking','sad','angry']
const sticker=(id,mode)=>`[[nova-sticker:v1:${id}:${mode}]]`
const row=(body,i)=>({id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),user_id:owner,body,created_at:date})
const original=[row(sticker('surprised','animated'),1),row(sticker('heart','still'),2),row('<img src="https://evil.invalid/tracker.gif" onerror="alert(1)">',3),row(sticker('../../private','animated'),4),row('texto '+sticker('happy','still'),5),row('Adorei este capítulo.',6)]
let checks=0,inserts=[],commentRows=[...original],mode='ok',commentsEnabled=true,authenticated=true
const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){if(!authenticated){res.statusCode=401;res.end('{}');return}res.end(JSON.stringify(user));return}
 if(p.endsWith('/community_post_feed')){res.end(JSON.stringify([{id:postId,author_id:owner,author_username:'qa',author_display_name:'Autor fictício',body:'Uma atualização de teste da comunidade.',visibility:'PUBLIC',comments_enabled:commentsEnabled,created_at:date,likes_count:0,comments_count:commentRows.length}]));return}
 if(p.endsWith('/post_comments')&&req.method==='POST'){
   let raw='';for await(const c of req)raw+=c
   const body=JSON.parse(raw);inserts.push(body)
   await new Promise(r=>setTimeout(r,250))
   if(mode==='limit'){res.statusCode=400;res.end('{"message":"RATE_LIMITED","code":"P0001"}');return}
   commentRows=[row(body.body,100+inserts.length),...commentRows]
   res.statusCode=201;res.end('null');return
 }
 if(p.endsWith('/post_comments')){res.end(JSON.stringify(commentRows));return}
 if(p.endsWith('/profiles')){res.end(JSON.stringify(new URL(req.url,db).searchParams.get('id')?.startsWith('in.')?[{id:owner,username:'qa',display_name:'Autor fictício'}]:{id:owner,username:'qa',display_name:'Autor fictício',role:'USER'}));return}
 res.end('[]')
})
async function openPage(browser,{width=390,reducedMotion='no-preference',saveData=false,account=true,effects='full',palette='classic',theme='light'}={}){
 const ctx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion})
 if(account)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
 await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
 await ctx.addInitScript(({saveData,effects,palette,theme})=>{
   const pref={palette,background:'default',effects,frame:'archive',surprises:true}
   localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify(pref))
   localStorage.setItem('archiveNovaAppearance:v1:account:aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',JSON.stringify(pref))
   localStorage.setItem('archiveNovaTheme',theme)
   localStorage.setItem('archiveNovaTheme:account:aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',theme)
   if(saveData){const connection=new EventTarget();connection.saveData=true;Object.defineProperty(navigator,'connection',{configurable:true,value:connection})}
 },{saveData,effects,palette,theme})
 const p=await ctx.newPage(),requests=[],errors=[]
 p.on('request',r=>requests.push(r.url()));p.on('pageerror',e=>errors.push(e.message))
 await p.goto(origin+'/posts')
 const post=p.locator('.community-post');await post.waitFor()
 await post.getByRole('button',{name:'Comentários da publicação'}).click()
 await post.getByText('Adorei este capítulo.',{exact:true}).waitFor()
 return {ctx,p,post,panel:post.locator('.post-comments-panel'),requests,errors}
}
const animatedRequests=requests=>requests.filter(url=>ids.some(id=>url.endsWith('/sticker-'+id+'.webp')))
const imgRequests=requests=>requests.filter(url=>url.includes('/nova-mascot/sticker-'))
const waitPoster=async image=>image.evaluate(el=>{if(el.complete)return el.naturalWidth;return new Promise(resolve=>{el.addEventListener('load',()=>resolve(el.naturalWidth),{once:true});el.addEventListener('error',()=>resolve(0),{once:true})})})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3183'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
   for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
   browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
   const screenshots=process.env.NOVA_QA_SCREENSHOTS
   if(screenshots)mkdirSync(screenshots,{recursive:true})
   if(process.env.NOVA_QA_FLAG_OFF==='1'){
     const {ctx,post,requests}=await openPage(browser)
     eq(await post.getByRole('button',{name:'Figurinhas Nova'}).count(),0)
     eq(await post.getByText('Figurinha Nova: Surpreso (animada).').count(),1)
     eq(await post.getByText('Figurinha Nova: Carinho.').count(),1)
     eq(imgRequests(requests).length,0)
     await ctx.close();return
   }
   for(const [width,theme] of [[320,'light'],[390,'dark'],[430,'light'],[1366,'dark']]){
     inserts=[];commentRows=[...original];mode='ok'
     const {ctx,p,post,panel,requests,errors}=await openPage(browser,{width,theme})
     eq(await panel.locator('figure.nova-comment-sticker').count(),2)
     eq(await panel.getByText(original[2].body,{exact:true}).count(),1)
     eq(await panel.getByText(original[3].body,{exact:true}).count(),1)
     eq(await panel.getByText(original[4].body,{exact:true}).count(),1)
     eq(requests.some(url=>url.includes('evil.invalid')||url.includes('/private.webp')),false)
     eq(animatedRequests(requests).length,0)
     const input=post.getByLabel('Comentário da publicação')
     await input.fill('Meu rascunho permanece')
     await post.getByRole('button',{name:'Figurinhas Nova'}).click()
     const picker=post.locator('.nova-sticker-picker')
     eq(await picker.getByRole('group',{name:'Expressões'}).getByRole('button').count(),6)
     eq(await picker.locator('.nova-sticker-grid button').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().height>=44)),true)
     for(const label of ['Feliz','Carinho','Surpreso','Pensativo','Triste','Bravo']){
       const option=picker.getByRole('button',{name:label,exact:true})
       await option.scrollIntoViewIfNeeded()
       eq(await waitPoster(option.locator('img')),224)
     }
     await picker.getByRole('button',{name:'Bravo',exact:true}).click()
     eq(await picker.getByRole('button',{name:'Bravo',exact:true}).getAttribute('aria-pressed'),'true')
     await picker.getByRole('button',{name:'Animada',exact:true}).click()
     eq(await picker.getByRole('button',{name:'Animada',exact:true}).getAttribute('aria-pressed'),'true')
     eq(animatedRequests(requests).length,0)
     eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
     await auditAccessibilityState(p,'nova-sticker-picker-'+width)
     if(screenshots){await picker.scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/picker-'+width+'.png'})}
     mode='limit';await picker.getByRole('button',{name:'Comentar figurinha'}).click()
     await p.getByText('Muitos comentários em pouco tempo.',{exact:false}).waitFor()
     eq(inserts.length,1);eq(commentRows.length,original.length);eq(await input.inputValue(),'Meu rascunho permanece')
     mode='ok'
     await picker.getByRole('button',{name:'Comentar figurinha'}).evaluate(el=>{el.click();el.click()})
     await post.locator('.nova-sticker-picker').waitFor({state:'hidden'})
     const posted=panel.locator('figure:has(img[alt="Mascote Nova: Bravo"])')
     await posted.waitFor()
     eq(inserts.length,2)
     eq(inserts[1].post_id,postId);eq(inserts[1].user_id,owner);eq(inserts[1].body,sticker('angry','animated'))
     eq(await input.inputValue(),'Meu rascunho permanece')
     eq(animatedRequests(requests).length,0)
     const play=posted.getByRole('button',{name:'Reproduzir animação'})
     await posted.scrollIntoViewIfNeeded()
     await play.click()
     await p.waitForFunction(()=>document.querySelector('.nova-comment-sticker img[alt="Mascote Nova: Bravo"]')?.dataset.playing==='true')
     eq(await waitPoster(posted.locator('img')),224)
     eq(animatedRequests(requests).some(url=>url.endsWith('/sticker-angry.webp')),true)
     if(screenshots){await p.screenshot({path:screenshots+'/comment-'+width+'.png'})}
     // The one-shot clip returns to poster without leaving a stale "stop"
     // button, and only a second explicit request begins another play.
     await p.waitForFunction(()=>document.querySelector('.nova-comment-sticker img[alt="Mascote Nova: Bravo"]')?.dataset.playing==='false')
     eq(await play.isEnabled(),true)
     await play.click()
     await p.waitForFunction(()=>document.querySelector('.nova-comment-sticker img[alt="Mascote Nova: Bravo"]')?.dataset.playing==='true')
     await p.emulateMedia({reducedMotion:'reduce'})
     await p.waitForFunction(()=>document.querySelector('.nova-comment-sticker img[alt="Mascote Nova: Bravo"]')?.dataset.playing==='false')
     eq(await play.isDisabled(),true)
     await input.fill('Comentário normal preservado')
     await post.getByRole('button',{name:'Enviar',exact:true}).click()
     await post.getByText('Comentário normal preservado',{exact:true}).waitFor()
     eq(inserts.length,3);eq(inserts[2].body,'Comentário normal preservado')
     eq(await input.inputValue(),'')
     eq(errors.length,0)
     await ctx.close()
   }
   for(const opts of [{reducedMotion:'reduce'},{saveData:true},{effects:'off'},{palette:'contrast'}]){
     commentRows=[...original]
     const {ctx,p,panel,requests}=await openPage(browser,opts)
     const image=panel.getByRole('img',{name:'Mascote Nova: Surpreso'})
     await image.scrollIntoViewIfNeeded()
     await p.waitForTimeout(300)
     eq(animatedRequests(requests).length,0)
     eq(await panel.getByRole('button',{name:'Reproduzir animação'}).isDisabled(),true)
     eq(await image.getAttribute('data-playing'),'false')
     await ctx.close()
   }
   // Scroll far away from the animating reaction; it must stop and not
   // resume when brought back into view.
   commentRows=[...original]
   {const {ctx,p,panel}=await openPage(browser,{width:390})
    const animated=panel.locator('figure:has(img[alt="Mascote Nova: Surpreso"])')
    await animated.scrollIntoViewIfNeeded()
    await animated.getByRole('button',{name:'Reproduzir animação'}).click()
    await p.waitForFunction(()=>document.querySelector('.nova-comment-sticker img[alt="Mascote Nova: Surpreso"]')?.dataset.playing==='true')
    await p.evaluate(()=>window.scrollTo(0,0))
    await p.waitForFunction(()=>document.querySelector('.nova-comment-sticker img[alt="Mascote Nova: Surpreso"]')?.dataset.playing==='false')
    await animated.scrollIntoViewIfNeeded()
    await p.waitForTimeout(200)
    eq(await animated.locator('img').getAttribute('data-playing'),'false')
    await ctx.close()
   }
   commentsEnabled=false;commentRows=[...original]
   {const {ctx,post}=await openPage(browser);eq(await post.getByRole('button',{name:'Figurinhas Nova'}).count(),0);eq(await post.getByText('Comentários desativados.',{exact:true}).count(),1);await ctx.close()}
   commentsEnabled=true;authenticated=false
   {const {ctx,post}=await openPage(browser,{account:false});eq(await post.getByRole('button',{name:'Figurinhas Nova'}).count(),0);eq(await post.getByLabel('Comentário da publicação').isDisabled(),true);await ctx.close()}
 }finally{await browser?.close();app.kill();stub.close();console.log('Mascot sticker comment browser assertions:',checks)}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
