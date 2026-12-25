// Local-only authenticated fixture; no real user, database, or external request.
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs')
const root=path.resolve(__dirname,'..'), origin='http://127.0.0.1:3298', db='http://127.0.0.1:3299'
const id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',workId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',chapterId='cccccccc-cccc-4ccc-accc-cccccccccccc',draftId='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:id,aud:'authenticated',role:'authenticated',session_id:id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const chapterText='Ficção de teste: texto do autor permanece exatamente igual.'
const chapterTitle='Capítulo fictício QA'
const authorWork={id:workId,creator_id:'eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',title:'Obra fictícia QA',summary:'Sinopse fictícia',visibility:'PUBLIC',status:'COMPLETE',rating:'GENERAL',language:'pt-BR',published_at:'2026-01-01',author_username:'qa',author_display_name:'Autor de teste',fandoms:[],tags:[],chapter_count:1,allow_comments:true,word_count:10}
const chapter={id:chapterId,work_id:workId,chapter_number:1,title:chapterTitle,content:'<p>'+chapterText+'</p>',content_html:'<p>'+chapterText+'</p>',content_json:{},status:'PUBLISHED',word_count:10,position:1,revision:1,updated_at:new Date(0).toISOString()}
const publishedNotice={title:'More connections. More stories. Creative freedom.',body:'Neutral fictional partnership for local QA.',destination:'partners',enabled:true}
const fixtureDraft={id:draftId,title:'Rascunho fictício QA',revision:1,created_at:'2026-01-01T00:00:00.000Z',updated_at:'2026-03-02T00:00:00.000Z',chapter_count:1,word_count:85,first_chapter_title:chapterTitle}
let checks=0,writes=0
const eq=(a,b,label)=>{assert.equal(a,b,label);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 const out=v=>res.end(JSON.stringify(v))
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user')return out(user)
 if(p==='/rest/v1/profiles')return out({id,role:'ADMIN',username:'qa',status:'ACTIVE',display_name:'QA'})
 if(p.endsWith('/get_work_detail'))return out({work:authorWork,chapters:[chapter]})
 if(p.endsWith('/get_writer_draft'))return out({id:draftId,title:'Rascunho fictício QA',revision:1,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString(),chapters:[chapter]})
 if(p.endsWith('/writer_workspace_state'))return out({assets:[],annotations:[],versions:[],activity:[],beta_invites:[],beta_feedback:[]})
 if(p.endsWith('/get_reader_preferences'))return out({theme:'LIGHT',font:'SERIF',font_size:19})
 if(p.endsWith('/get_reading_progress'))return out({chapter_id:chapterId,scroll_offset:0,progress:0})
 if(p.endsWith('/save_writer_draft')){writes++;return out({ok:true,conflict:false,draft_revision:2,chapter_revision:2,updated_at:new Date().toISOString()})}
 if(p.endsWith('/public_get_partner_notice'))return out(publishedNotice)
 if(p.endsWith('/admin_get_partner_notice'))return out({revision:1,published:publishedNotice,draft:publishedNotice})
 if(p.endsWith('/creator_dashboard'))return out({totals:{works:1,drafts:1,words:85,hits:12,kudos:4,comments:0,followers:2},works:[],top_works:[],recent_comments:[]})
 if(p.endsWith('/my_writer_drafts'))return out([fixtureDraft])
 if(p.endsWith('/platform_public_settings'))return out({})
 return out([])
})
;(async()=>{
 await new Promise(ok=>stub.listen(3299,'127.0.0.1',ok))
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3298'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<80;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox']})
  const dir=process.env.NOVA_QA_SCREENSHOTS
  if(dir)fs.mkdirSync(dir,{recursive:true})
  for(const width of [320,390,1366]){
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
   await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
   await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
   const page=await ctx.newPage(),errors=[]; page.setDefaultTimeout(12000)
   page.on('pageerror',e=>errors.push(e.message))
   const pressed=async lang=>{const expected=lang==='en'?'English':'Português (Brasil)';if(!await page.getByRole('button',{name:expected,exact:true}).isVisible()){const menu=page.getByRole('button',{name:/Open menu|Abrir menu/});if(await menu.isVisible())await menu.click()}await page.getByRole('button',{name:expected,exact:true}).click();await page.waitForFunction(l=>document.documentElement.lang===l,lang);eq(await page.getByRole('button',{name:expected,exact:true}).getAttribute('aria-pressed'),'true','pressed')}
   const overflow=async label=>eq(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,label+' overflow '+width)
   const shot=async label=>{if(dir)await page.screenshot({path:path.join(dir,label+'-'+width+'.png')})}
   await page.goto(origin+'/')
   await page.getByText('More connections. More stories. Creative freedom.',{exact:true}).waitFor()
   eq(await page.locator('a.nova-partner-notice-link').getAttribute('href'),'/partners','public managed partner destination')
   await pressed('pt-BR')
   await page.getByText(publishedNotice.title,{exact:true}).waitFor()
   eq(await page.locator('.nova-partner-notice-link h2').innerText(),publishedNotice.title,'keep managed text unchanged')
   eq(await page.locator('.nova-partner-notice-link').getAttribute('aria-label'),'Saiba mais sobre a parceria comunitária','localized CTA')
   await page.locator('.nova-partner-notice-link').click(); await page.waitForURL('**/partners'); await page.getByRole('heading',{name:/Mais conexões/}).waitFor()
   await overflow('partner');await shot('partner-pt')
   await page.goto(origin+'/works/'+workId)
   await page.locator('.public-reader-rich').waitFor()
   eq(await page.locator('.public-reader-rich').innerText(),chapterText,'reader text PT')
   eq(await page.locator('.public-reader-rich').getAttribute('lang'),'pt-BR','work lang')
   await page.getByRole('button',{name:'Preferências de leitura'}).waitFor()
   await pressed('en')
   await page.getByRole('button',{name:'Reading preferences'}).click()
   await page.getByRole('slider',{name:/Spacing/}).waitFor()
   eq(await page.locator('.public-reader-rich').innerText(),chapterText,'reader text EN')
   eq(await page.locator('.public-reader-rich').getAttribute('lang'),'pt-BR','work lang after toggle')
   await overflow('reader');await shot('reader-en')
   await page.goto(origin+'/write/'+draftId)
   const chapterBox=page.getByRole('textbox',{name:'Chapter text',exact:true})
   await chapterBox.waitFor()
   await page.getByRole('toolbar',{name:'Formatting tools'}).waitFor()
   eq(await page.getByRole('button',{name:'Bold B',exact:true}).count(),1,'English Writer toolbar')
   eq(await chapterBox.innerText(),chapterText,'writer text EN')
   const before=writes
   await pressed('pt-BR')
   await page.getByRole('textbox',{name:'Texto do capítulo',exact:true}).waitFor()
   await page.getByRole('toolbar',{name:'Ferramentas de formatação'}).waitFor()
   eq(await page.getByRole('button',{name:'Negrito B',exact:true}).count(),1,'Portuguese Writer toolbar')
   eq(await page.getByRole('textbox',{name:'Texto do capítulo',exact:true}).innerText(),chapterText,'writer text PT')
   await page.waitForTimeout(1600)
   eq(writes,before,'language change must not save or mutate draft')
   await overflow('writer');await shot('writer-pt')
   await page.reload({waitUntil:'domcontentloaded'})
   await page.getByRole('textbox',{name:'Texto do capítulo',exact:true}).waitFor()
   eq(await page.locator('html').getAttribute('lang'),'pt-BR','persisted editor lang')
   await pressed('en')
   eq(await page.getByRole('textbox',{name:'Chapter text',exact:true}).innerText(),chapterText,'writer text after reload')
   await page.goto(origin+'/dashboard')
   await page.locator('.studio-resume').waitFor()
   eq(await page.locator('.studio-resume h2').innerText(),fixtureDraft.title,'dashboard real latest title')
   eq(await page.locator('.studio-resume-action').getAttribute('href'),'/write/'+draftId,'resume correct draft')
   await page.getByText('Your next chapter',{exact:true}).waitFor()
   const draftsTab=page.locator('.studio-tabs button').nth(2);eq((await draftsTab.innerText()).replace(/\s+/g,' ').trim(),'Drafts 1','localized drafts tab');await draftsTab.click()
   eq(await draftsTab.getAttribute('aria-pressed'),'true','selected drafts')
   await page.getByRole('button',{name:'Overview',exact:true}).click()
   await overflow('dashboard');await shot('dashboard-en')
   await pressed('pt-BR');await page.getByText('Seu próximo capítulo',{exact:true}).waitFor()
   eq(await page.locator('.studio-resume h2').innerText(),fixtureDraft.title,'localized interface not authored title')
   await overflow('dashboard pt');await shot('dashboard-pt')
   await pressed('en')
   // Admin preview retains original creative text and never publishes it.
   await page.goto(origin+'/admin/ads')
   await page.getByRole('heading',{name:'Banners and pop-ups'}).waitFor()
   await page.getByRole('heading',{name:'Public homepage banner'}).waitFor()
   eq(await page.getByRole('textbox',{name:'Banner title',exact:true}).inputValue(),publishedNotice.title,'managed title preserved')
   await page.getByRole('button',{name:'+ New',exact:true}).click()
   await page.getByRole('textbox',{name:'Title',exact:true}).fill('Criativo fictício QA')
   await page.getByRole('textbox',{name:'Text',exact:true}).fill('Mensagem de teste.')
   await pressed('pt-BR')
   await page.getByRole('heading',{name:'Banner público da página inicial'}).waitFor()
   eq(await page.getByRole('textbox',{name:'Título do banner',exact:true}).inputValue(),publishedNotice.title,'managed title PT unchanged')
   eq(await page.getByRole('textbox',{name:'Título',exact:true}).inputValue(),'Criativo fictício QA','partner creative title')
   eq(await page.getByRole('textbox',{name:'Texto',exact:true}).inputValue(),'Mensagem de teste.','partner creative body')
   await page.getByRole('button',{name:'Salvar rascunho',exact:true}).click()
   await page.getByText('Rascunho salvo neste navegador.',{exact:true}).waitFor()
   await overflow('admin');await shot('partner-admin-pt')
   eq(errors.length,0,'browser page errors')
   console.log('PASS',width,checks,'assertions so far')
   await ctx.close()
  }
  console.log('Authenticated bilingual assertions:',checks)
 }finally{await browser?.close();app.kill();stub.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
