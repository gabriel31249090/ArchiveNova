/** Local browser test; use only mocked Supabase auth/content, no production. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),{mkdirSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..')
const {auditAccessibilityState}=require('./accessibility-state.cjs')
const origin='http://127.0.0.1:3187',db='http://127.0.0.1:3119',owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',postId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user={id:owner,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const date=new Date().toISOString(),ids=['happy','heart','surprised','thinking','sad','angry']
const sticker=(id,mode)=>`[[nova-sticker:v1:${id}:${mode}]]`
const row=(body,i)=>({id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),user_id:owner,body,created_at:date})
const mixed='Muito bom 😀 :nova_feliz: ❤️!';const suspicious='texto :nova_../../privado: <img src="https://evil.invalid/x">'
const original=[row(sticker('surprised','animated'),1),row(sticker('heart','still'),2),row(mixed,3),row(suspicious,4),row(sticker('body-wave','animated'),5),row('Adorei este capítulo.',6),row(':nova_feliz:'.repeat(21),7)]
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
const animatedRequests=requests=>requests.filter(url=>/\/nova-mascot\/(?:sticker|visit)-[a-z-]+\.webp$/.test(url)&&!url.endsWith('-poster.webp'))
const imgRequests=requests=>requests.filter(url=>/\/nova-mascot\/(?:sticker|visit)-/.test(url))
const waitPoster=async image=>image.evaluate(el=>{if(el.complete)return el.naturalWidth;return new Promise(resolve=>{el.addEventListener('load',()=>resolve(el.naturalWidth),{once:true});el.addEventListener('error',()=>resolve(0),{once:true})})})
;(async()=>{
 await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3187'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
   for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
   browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
   const screenshots=process.env.NOVA_QA_SCREENSHOTS
   if(screenshots)mkdirSync(screenshots,{recursive:true})
   if(process.env.NOVA_QA_FLAG_OFF==='1'){
     const {ctx,post,panel,requests}=await openPage(browser)
     eq(await post.getByRole('button',{name:'Figurinhas Nova'}).count(),0)
     eq(await post.getByText(mixed,{exact:true}).count(),1)
     eq(await post.getByText('Figurinha Nova: Acenando (animada).').count(),1)
     eq(await panel.locator('.nova-inline-emoji').count(),0)
     await post.getByRole('button',{name:'Emojis',exact:true}).click()
     eq(await post.getByRole('button',{name:'Nova',exact:true}).count(),0)
     await post.getByRole('button',{name:'Sorriso',exact:true}).click()
     eq(await post.getByLabel('Comentário da publicação').inputValue(),'😀')
     eq(imgRequests(requests).length,0)
     await ctx.close();return
   }
   for(const [width,theme] of [[320,'light'],[390,'dark'],[430,'light'],[1366,'dark']]){
     inserts=[];commentRows=[...original];mode='ok'
     const {ctx,p,post,panel,requests,errors}=await openPage(browser,{width,theme})
     eq(await panel.locator('figure.nova-comment-sticker').count(),3)
     eq(await panel.getByText(suspicious,{exact:true}).count(),1)
     const firstMixed=panel.locator('.nova-comment-text').filter({hasText:'Muito bom'})
     eq(await firstMixed.getByRole('img',{name:'Nova Feliz'}).count(),1)
     eq(await firstMixed.textContent(),'Muito bom 😀  ❤️!')
     const flood=panel.locator('.nova-comment-text').filter({hasText:':nova_feliz:'})
     eq(await flood.getByRole('img',{name:'Nova Feliz'}).count(),20)
     eq(await flood.textContent(),':nova_feliz:')
     eq(requests.some(url=>url.includes('evil.invalid')||url.includes('/privado')),false)
     eq(animatedRequests(requests).length,0)
     const input=post.getByLabel('Comentário da publicação')
     await input.fill('Amei  hoje')
     await input.evaluate(el=>el.setSelectionRange(5,5))
     await post.getByRole('button',{name:'Emojis',exact:true}).click()
     const picker=post.locator('.nova-emoji-picker')
     const grid=picker.getByRole('group',{name:'Emojis disponíveis'})
     eq(await grid.getByRole('button').count(),6)
     eq(await grid.locator('img').count(),6)
     await grid.getByRole('button',{name:'Nova Feliz'}).focus()
     await grid.getByRole('button',{name:'Nova Feliz'}).press('ArrowRight')
     eq(await p.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Nova Carinho')
     const search=picker.getByLabel('Pesquisar emojis')
     await search.fill('livro aberto')
     eq(await grid.getByRole('button').count(),1)
     await grid.getByRole('button',{name:'Livro aberto',exact:true}).click()
     await p.waitForFunction(()=>document.querySelector('input[name=comment]')?.value==='Amei 📖 hoje')
     eq(await input.inputValue(),'Amei 📖 hoje')
     await picker.getByRole('button',{name:'Nova',exact:true}).click()
     await grid.getByRole('button',{name:'Nova Feliz'}).click()
     await p.waitForFunction(()=>document.querySelector('input[name=comment]')?.value==='Amei 📖:nova_feliz: hoje')
     eq(await input.inputValue(),'Amei 📖:nova_feliz: hoje')
     eq(await post.getByRole('region',{name:'Prévia do comentário'}).getByRole('img',{name:'Nova Feliz'}).count(),1)
     await search.fill('familia')
     eq(await grid.getByRole('button').count(),1)
     await grid.getByRole('button',{name:'Família',exact:true}).click()
     await search.fill('pele media')
     eq(await grid.getByRole('button').count(),1)
     await grid.getByRole('button',{name:'Gostei pele média',exact:true}).click()
     const draft='Amei 📖:nova_feliz:👨‍👩‍👧‍👦👍🏽 hoje'
     eq(await input.inputValue(),draft)
     await search.fill('xyz-nao-existe')
     await picker.getByText('Nenhum emoji encontrado.',{exact:false}).waitFor()
     await picker.getByRole('button',{name:'Corações',exact:true}).click()
     eq(await grid.getByRole('button',{name:'Coração vermelho',exact:true}).count(),1)
     eq(await grid.locator('button').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().height>=44)),true)
     eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
     await auditAccessibilityState(p,'nova-emoji-picker-'+width)
     if(screenshots){await p.waitForTimeout(350);await picker.scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/unicode-picker-'+width+'.png'})}
     await picker.getByRole('button',{name:'Nova',exact:true}).click()
     if(screenshots){await p.waitForTimeout(350);await picker.scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/nova-emoji-'+width+'.png'})}
     await grid.getByRole('button',{name:'Nova Feliz'}).focus()
     await grid.getByRole('button',{name:'Nova Feliz'}).press('Escape')
     eq(await picker.count(),0)
     eq(await post.getByRole('button',{name:'Emojis',exact:true}).evaluate(el=>document.activeElement===el),true)
     eq(await input.inputValue(),draft)
     // A body-animation sticker is also an independent comment. No clip
     // should load simply by choosing a sticker or inserting emojis.
     await post.getByRole('button',{name:'Figurinhas Nova'}).click()
     const stickers=post.locator('.nova-sticker-picker')
     await stickers.getByRole('button',{name:'Corpo inteiro',exact:true}).click()
     const bodyGrid=stickers.getByRole('group',{name:'Gestos do mascote'})
     eq(await bodyGrid.getByRole('button').count(),9)
     for(const label of ['Acenando','Agradecendo','Pulando','Festa','Lendo','Correndo','Sonolento','Buscando um livro','Escrevendo']){
       const picture=bodyGrid.getByRole('button',{name:label,exact:true}).locator('img')
       await picture.scrollIntoViewIfNeeded()
       eq(await waitPoster(picture),224)
     }
     await bodyGrid.getByRole('button',{name:'Correndo',exact:true}).click()
     await stickers.getByRole('button',{name:'Animada',exact:true}).click()
     eq(animatedRequests(requests).length,0)
     await auditAccessibilityState(p,'nova-body-sticker-'+width)
     if(screenshots){await p.waitForTimeout(350);await stickers.scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/body-stickers-'+width+'.png'})}
     await stickers.getByRole('button',{name:'Comentar figurinha'}).click()
     const bodyComment=panel.locator('figure:has(img[alt="Mascote Nova: Correndo"])')
     await bodyComment.waitFor()
     eq(inserts.length,1)
     eq(inserts[0].body,sticker('body-run','animated'))
     eq(await input.inputValue(),draft)
     eq(animatedRequests(requests).length,0)
     await bodyComment.scrollIntoViewIfNeeded()
     await bodyComment.getByRole('button',{name:'Reproduzir animação'}).click()
     await p.waitForFunction(()=>document.querySelector('img[alt="Mascote Nova: Correndo"]')?.dataset.playing==='true')
     eq(await waitPoster(bodyComment.locator('img')),224)
     eq(animatedRequests(requests).some(url=>url.endsWith('/visit-run-circle.webp')),true)
     await p.waitForFunction(()=>document.querySelector('img[alt="Mascote Nova: Correndo"]')?.dataset.playing==='false')
     await post.getByRole('button',{name:'Enviar',exact:true}).click()
     const sent=panel.locator('.nova-comment-text').filter({hasText:'Amei 📖'})
     await sent.waitFor()
     eq(inserts.length,2)
     eq(inserts[1].body,draft)
     eq(await sent.textContent(),'Amei 📖👨‍👩‍👧‍👦👍🏽 hoje')
     eq(await sent.getByRole('img',{name:'Nova Feliz'}).count(),1)
     eq(await post.getByRole('region',{name:'Prévia do comentário'}).count(),0)
     eq(await input.inputValue(),'')
     if(screenshots){await sent.scrollIntoViewIfNeeded();await p.screenshot({path:screenshots+'/mixed-comment-'+width+'.png'})}
     eq(errors.length,0)
     await ctx.close()
   }
   commentsEnabled=false;commentRows=[...original]
   {const {ctx,post}=await openPage(browser);eq(await post.getByRole('button',{name:'Emojis',exact:true}).count(),0);await ctx.close()}
   commentsEnabled=true;authenticated=false
   {const {ctx,post}=await openPage(browser,{account:false});eq(await post.getByRole('button',{name:'Emojis',exact:true}).count(),0);await ctx.close()}
 }finally{await browser?.close();app.kill();stub.close();console.log('Emoji and body-sticker browser assertions:',checks)}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
