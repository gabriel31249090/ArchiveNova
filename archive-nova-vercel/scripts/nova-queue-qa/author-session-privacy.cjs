const {auditModal}=require('./modal-accessibility.cjs')
/** Fictional local author accounts; no real author or manuscript data. */
const engine=require('./browser-engine.cjs'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const widA='eeeeeeee-eeee-4eee-aeee-eeeeeeeeeeee',widB='ffffffff-ffff-4fff-afff-ffffffffffff',did='cccccccc-cccc-4ccc-accc-cccccccccccc',cid='dddddddd-dddd-4ddd-addd-dddddddddddd',invite='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const who=id=>id===a?'Alfa':'Beta',date=new Date(0).toISOString()
const draft=id=>({id:did,title:'Rascunho privado '+who(id)+' QA',revision:1,created_at:date,updated_at:date,chapter_count:1,word_count:10,first_chapter_title:'Capítulo QA'})
const work=id=>({id:id===a?widA:widB,creator_id:id,title:'Obra privada '+who(id)+' QA',summary:'Sinopse privada '+who(id)+' QA',visibility:'PRIVATE',status:'ONGOING',rating:'GENERAL',fandoms:['QA'],tags:[],word_count:10,chapter_count:1,author_username:'qa_'+who(id).toLowerCase(),updated_at:date,created_at:date})
const chapter=id=>({id:cid,work_id:id===a?widA:widB,chapter_number:1,title:'Capítulo privado '+who(id)+' QA',content:'<p>Texto privado '+who(id)+' QA</p>',status:'DRAFT',word_count:10,created_at:date,updated_at:date})
let pdfSupportedOnly=false,exportLanguage="pt-BR",exportEmpty=false,exportMode="normal",scheduleMode="normal",scheduledDate="",versionMode="normal",dashboardMode="normal",studioDraftTitle="",studioDuplicate=false,commentsMode="normal",analyticsMode="normal",writerHomeMode="normal",delay=false,writeDelay=false,reads=[],writes=[],checks=0,admin=true,mutationError=null
const publicErrorMode=process.env.NOVA_QA_PUBLIC_ERRORS==='1',privateFixtureMarker='QA_FICTIONAL_PROVIDER_DETAIL'
const eq=(x,y)=>{assert.deepEqual(x,y);checks++},sleep=ms=>new Promise(r=>setTimeout(r,ms))
const stub=createServer(async(req,res)=>{
 const url=new URL(req.url,db),p=url.pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/profiles'))return actor?send(200,{id:actor,username:'qa_'+who(actor).toLowerCase(),display_name:'Autor '+who(actor),role:actor===a&&admin&&(process.env.NOVA_QA_SUPPORT==='1'||process.env.NOVA_QA_LEGACY_SUPPORT==='1'||process.env.NOVA_QA_AUTH_VISUAL==='1')?'ADMIN':'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/creator_support_profiles')||p.endsWith('/project_support_config')){
   const project=p.endsWith('/project_support_config')
   if(req.method==='POST'){writes.push({actor,p,body});return send(200,[])}
   reads.push({actor,type:project?'project-support':'creator-support'})
   if(delay&&actor===a)await sleep(1300)
   if(!actor||project&&(actor!==a||!admin))return send(403,{})
   return send(200,[{user_id:actor,id:project?1:undefined,enabled:false,message:project?'Fixture do projeto QA':'Configuração '+who(actor)+' QA',pix_key:project?'project@example.invalid':who(actor).toLowerCase()+'@example.invalid',pix_receiver_name:'Fictício QA',pix_city:'CIDADE QA',paypal_url:'',ko_fi_url:'',mercado_pago_url:'',other_label:'',other_url:''}])
 }
 if(p.endsWith('/my_writer_drafts')){reads.push({actor,type:'drafts'});if(delay&&actor===a)await sleep(1300);if(!actor)return send(403,{})
 if(writerHomeMode==='error')return send(503,{message:'QA unavailable'})
 if(writerHomeMode==='empty')return send(200,[])
 if(writerHomeMode==='studio')return send(200,[{...draft(actor),title:studioDraftTitle||draft(actor).title,word_count:1234,updated_at:new Date().toISOString()},...(studioDuplicate?[{...draft(actor),id:widB,title:'Cópia QA',updated_at:new Date().toISOString()}]:[])])
 return send(200,writerHomeMode==='list'?[{...draft(actor),word_count:1234,project_word_goal:2000,updated_at:new Date(Date.now()-3600000).toISOString()},{...draft(actor),id:widA,title:'',first_chapter_title:'Moon chapter QA',word_count:2345,updated_at:new Date(Date.now()-7200000).toISOString()}]:[draft(actor)])}
 if(p.endsWith('/chapter_version_history')){reads.push({actor,type:'versions'});if(delay&&actor===a)await sleep(1300);if(!actor)return send(403,{});if(versionMode==='error')return send(503,{message:'QA unavailable'});if(versionMode==='empty')return send(200,[]);const v={id:did,chapter_id:cid,chapter_number:1,chapter_title:'Versão privada '+who(actor)+' QA',version_number:2,word_count:20,status:'DRAFT',created_at:date};return send(200,versionMode==='list'?[{...v,word_count:1234,created_at:'2026-12-25T12:00:00Z'},{...v,id:widB,version_number:1,word_count:1,status:'PUBLISHED',created_at:'2026-12-24T12:00:00Z'},{...v,id:widA,chapter_id:widA,chapter_number:2,chapter_title:'Moon chapter QA',status:'SCHEDULED',word_count:5678,created_at:'2026-12-26T12:00:00Z'}]:[v])}
 if(p.endsWith('/creator_analytics')){reads.push({actor,type:'analytics'});if(delay&&actor===a)await sleep(1300);if(!actor)return send(403,{})
 if(analyticsMode==='error')return send(503,{message:'QA fixture unavailable'})
 if(analyticsMode==='empty')return send(200,{chapters:[],sources:[]})
 const row={id:cid,work_id:work(actor).id,work_title:'Métrica privada '+who(actor)+' QA',chapter_number:1,title:'Capítulo QA',hits:5,unique_30d:4,retention:70}
 if(analyticsMode==='list')return send(200,{chapters:[{...row,hits:1250,retention:100},{...row,id:did,title:'Capítulo 2 QA',chapter_number:2,hits:2500,retention:200},{...row,id:widB,work_id:did,work_title:'Outro livro QA',title:null,hits:0,retention:100}],sources:[{source:'Direct QA',hits:3000},{source:'Search QA',hits:750}]})
 return send(200,{chapters:[row],sources:[{source:'QA',hits:5}]})}
 if(p.endsWith('/creator_comment_center')){reads.push({actor,type:'comments'});if(delay&&actor===a)await sleep(1300);if(commentsMode==='error')return send(503,{message:'QA unavailable'});if(commentsMode==='empty')return send(200,[]);return actor?send(200,[{id:cid,chapter_id:cid,parent_id:null,body:'Comentário privado '+who(actor)+' QA',created_at:date,work_id:work(actor).id,work_title:'Obra QA',chapter_number:1,chapter_title:'Capítulo QA',user_id:actor,username:'leitor_qa',display_name:'Leitor QA'},{id:did,chapter_id:cid,parent_id:null,body:'Segundo comentário '+who(actor)+' QA',created_at:date,work_id:work(actor).id,work_title:'Obra QA',chapter_number:2,chapter_title:'Capítulo QA',user_id:actor,username:'leitor_qa',display_name:'Leitor QA'}]):send(403,{})}
 if(p.endsWith('/creator_dashboard')){
 if(!actor)return send(403,{})
 if(dashboardMode==='error')return send(503,{message:'QA unavailable'})
 if(dashboardMode==='list')return send(200,{totals:{works:1,drafts:1,words:1234,ongoing:1,hits:2500,kudos:12,bookmarks:3,comments:1,unread_notifications:2},works:[{...work(actor),word_count:1234,hits_count:2500,kudos_count:12,comments_count:1}],top_works:[{...work(actor),word_count:1234,hits_count:2500,kudos_count:12,comments_count:1}],recent_comments:[{id:cid,body:'Mensagem QA',created_at:new Date().toISOString(),chapter_id:cid,chapter_number:2,chapter_title:'Capítulo QA',work_id:work(actor).id,work_title:'Obra QA',user_id:actor,username:'leitor_qa',display_name:'Leitor QA'}]})
 return send(200,{totals:{works:1,drafts:1},works:[work(actor)],top_works:[work(actor)],recent_comments:[]})
 }
 if(p.endsWith('/fandoms')||p.endsWith('/tags')){
   const q=url.searchParams.get('name')||'',kind=p.endsWith('/fandoms')?'fandoms':'tags'
   reads.push({actor,type:'taxonomy',q,kind})
   if(q.includes('slow')){await sleep(850);return send(200,[{id:'slow',name:'Slow response QA'}])}
   if(q.includes('star'))return send(200,[{id:'star-a',name:'Star Archive QA'},{id:'star-b',name:'Star Tales QA'}])
   if(q.includes('error'))return send(503,{message:'QA unavailable'})
   if(q.includes('moon'))return send(200,[{id:'moon',name:'Moon Anthology QA'}])
   return send(200,[])
 }
 if(exportMode!=='normal'&&p.endsWith('/works')){reads.push({actor,type:'export-work'});if(delay&&actor===a)await sleep(1300);if(exportMode==='error')return send(503,{message:'QA unavailable'});if(!actor||url.searchParams.get('id')!=='eq.'+work(actor).id)return send(200,[]);return send(200,[{...work(actor),language:exportLanguage,summary:'Synopsis QA & moon <paper>\nSecond synopsis line '+(pdfSupportedOnly?'★':'✨')}])}
 if(exportMode!=='normal'&&p.includes('/writer-media-private/')){if(actor!==a)return send(403,{});const bytes=await require('sharp')({create:{width:64,height:40,channels:3,background:'#dc7299'}}).webp().toBuffer();res.setHeader('content-type','image/webp');res.statusCode=200;res.end(bytes);return}
 if(p.endsWith('/public_work_cards')){
   const id=url.searchParams.get('id');reads.push({actor,type:'works'})
   if(!actor||id&&id!=='eq.'+work(actor).id)return send(200,[])
   return send(200,[work(actor)])
 }
 if(p.endsWith('/chapters')){reads.push({actor,type:'chapters'});if(exportMode==='list'){if(!actor)return send(403,{});if(exportEmpty)return send(200,[]);const figure='<figure data-writer-image="true" data-width="70" data-layout="center"><img src="/api/writer-media/'+actor+'/'+did+'.webp" alt="Illustration QA"><figcaption>Caption QA</figcaption></figure>';return send(200,[{...chapter(actor),content:'<p>First paragraph QA. Café Καλημέρα Привет ★ 😀 '+(pdfSupportedOnly?'':'漢')+'</p><p>'+('longword'.repeat(24))+'</p>'+figure+'<p>Last paragraph QA.</p>',notes_before:'Before note QA & café <paper>\nSecond before line',notes_after:'After note QA & stars '+(pdfSupportedOnly?'★':'✨')+'\nSecond after line'},{...chapter(actor),id:did,chapter_number:2,title:'Second chapter QA',content:'<p>Second manuscript QA.</p>',notes_before:'',notes_after:''}])}if(scheduleMode!=='normal'){if(delay&&actor===a)await sleep(1300);if(!actor)return send(403,{});if(scheduleMode==='error')return send(503,{message:'QA unavailable'});if(scheduleMode==='empty')return send(200,[]);return send(200,[{...chapter(actor),...(scheduledDate?{status:'SCHEDULED',scheduled_for:scheduledDate}:{})},{...chapter(actor),id:did,chapter_number:2,title:'Second chapter QA',status:'SCHEDULED',scheduled_for:'2027-01-15T12:00:00Z'},{...chapter(actor),id:widB,chapter_number:3,title:'Third chapter QA',status:'PUBLISHED'}])}return actor?send(200,publicErrorMode?[chapter(actor),{...chapter(actor),id:'99999999-9999-4999-8999-999999999999',chapter_number:2,title:'Segundo capítulo QA'}]:[chapter(actor)]):send(403,{})}
 if(p.endsWith('/writer_beta_preview')){reads.push({actor,type:'beta'});return actor===a?send(200,{draft_id:did,title:'Leitura beta privada Alfa QA',invite_id:cid,chapters:[{id:cid,title:'Capítulo beta QA',position:1,content_html:'<p>Segredo beta Alfa QA</p>',word_count:10}]}):send(403,{message:'INVITE_NOT_CLAIMED'})}
 if(/restore_chapter_version$|schedule_chapter$|creator_reply_comment$|create_writer_draft$|rename_writer_draft$|delete_writer_draft$|duplicate_writer_draft$|writer_beta_claim$|writer_claim_beta_invite$|writer_beta_leave_feedback$|update_work$|update_chapter$|delete_chapter$|reorder_chapters$|add_chapter$|delete_work$/.test(p)){
   writes.push({actor,p,body});if(writeDelay)await sleep(1200)
   if(mutationError)return send(400,{code:'P0001',message:mutationError,details:privateFixtureMarker,hint:privateFixtureMarker})
   if(scheduleMode==='list'&&p.endsWith('/schedule_chapter')&&body.target_chapter===cid)scheduledDate=body.publish_at
   if(dashboardMode==='list'&&p.endsWith('/rename_writer_draft'))studioDraftTitle=body.next_title
   if(dashboardMode==='list'&&p.endsWith('/duplicate_writer_draft')){studioDuplicate=true;return send(200,widB)}
   return p.endsWith('/create_writer_draft')?send(200,{id:did}):send(200,null)
 }
 if(p.endsWith('/get_writer_draft'))return actor?send(200,{...draft(actor),chapters:[{id:cid,title:'Capítulo QA',content_html:'<p>Texto na nuvem QA</p>',revision:1,position:1,word_count:5,updated_at:date}]}):send(403,{})
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser,fixture
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  fixture=await engine.fixture(3109);browser=await engine.launch()
  async function open(width=390,id=a,path="/write",seed=null,theme=null,timezoneId=null){const ctx=await browser.newContext({...fixture.context,...(timezoneId?{timezoneId}:{}),viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme||'light'});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:fixture.origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>engine.routeLocalFixture(r,fixture,db));await engine.isolateMockNetwork(ctx);if(theme)await ctx.addInitScript(theme=>{localStorage.setItem('archiveNovaTheme',theme)},theme);if(seed)await ctx.addInitScript(({key,value})=>{if(!sessionStorage.getItem('qaSeed')){localStorage.setItem(key,JSON.stringify(value));sessionStorage.setItem('qaSeed','1')}},seed);await ctx.addInitScript(()=>localStorage.setItem('archive-nova:ui-locale:v1','pt-BR'));const p=await ctx.newPage();await p.goto(fixture.origin+path);return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:fixture.origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  if(process.env.NOVA_QA_EXPORT_LOCALE==='1'){
    const fs=require('node:fs'),axe=require('axe-core'),zip=require('jszip'),pdf=require('pdf-lib'),out=process.env.NOVA_QA_SCREENSHOTS
    const verifyFile=async(format,path,context,empty=false)=>{
      const bytes=fs.readFileSync(path);eq(bytes.length>0,true)
      if(format==='TXT'){const text=bytes.toString('utf8');for(const token of ['First paragraph QA.','Illustration QA','Caption QA','Last paragraph QA.','Second manuscript QA.','Before note QA','After note QA'])eq(text.includes(token),true);eq(text.indexOf('First paragraph QA.')<text.indexOf('Last paragraph QA.'),true)}
      if(format==='PDF'){
        const doc=await pdf.PDFDocument.load(bytes),exec=require('node:child_process').execFileSync
        eq(doc.getPageCount()>0,true);eq(bytes.length<2*1024*1024,true)
        const text=exec('pdftotext',[path,'-'],{encoding:'utf8'})
        for(const token of ['First paragraph QA.','Last paragraph QA.','Second manuscript QA.','Before note QA','After note QA','Caption QA','Café','Καλημέρα','Привет','★','😀'])eq(text.includes(token),true)
        eq(text.replace(/\s/g,'').includes('longword'.repeat(24)),true)
        const imageList=exec('pdfimages',['-list',path],{encoding:'utf8'});eq(/\b64\s+40\b/.test(imageList),true)
        const attachments=exec('pdfdetach',['-list',path],{encoding:'utf8'})
        if(pdfSupportedOnly){eq(attachments.includes('0 embedded files'),true);eq(!text.includes('�'),true)}
        else{
          eq(attachments.includes('1 embedded files'),true);eq(text.includes('UTF-8'),true);eq(text.includes('�'),true)
          const tmp=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'nova-pdf-text-'))
          try{const target=require('node:path').join(tmp,'original.txt');exec('pdfdetach',['-save','1','-o',target,path]);const original=fs.readFileSync(target,'utf8');for(const token of ['Café Καλημέρα Привет ★ 😀 漢','Second synopsis line ✨','After note QA & stars ✨','longword'.repeat(24)])eq(original.includes(token),true)}finally{fs.rmSync(tmp,{recursive:true,force:true})}
        }
        if(out&&exportLanguage==='pt-BR'&&!pdfSupportedOnly){fs.copyFileSync(path,out+'/pdf-synthetic-example.pdf');exec('pdftoppm',['-f','1','-l','1','-scale-to','1100','-png','-singlefile',path,out+'/pdf-proof-page'])}
      }
      if(format==='DOCX'){const z=await zip.loadAsync(bytes);const xml=await z.file('word/document.xml').async('string');for(const token of ['First paragraph QA.','Last paragraph QA.','Second manuscript QA.','Before note QA','After note QA','Caption QA'])eq(xml.includes(token),true);eq(Object.keys(z.files).some(n=>n.startsWith('word/media/')&&n.endsWith('.png')),true)}
      if(format==='EPUB'){
        const z=await zip.loadAsync(bytes),{DOMParser}=require('@xmldom/xmldom'),errors=[],parse=xml=>new DOMParser({errorHandler:{warning:m=>errors.push(m),error:m=>errors.push(m),fatalError:m=>errors.push(m)}}).parseFromString(xml,'application/xml')
        eq(await z.file('mimetype').async('string'),'application/epub+zip');eq(bytes.readUInt32LE(0),0x04034b50);eq(bytes.readUInt16LE(8),0);eq(bytes.toString('utf8',30,30+bytes.readUInt16LE(26)),'mimetype')
        const opf=await z.file('OEBPS/content.opf').async('string'),packageDoc=parse(opf),overview=await z.file('OEBPS/overview.xhtml').async('string'),overviewDoc=parse(overview),nav=parse(await z.file('OEBPS/nav.xhtml').async('string'))
        const get=(doc,tag)=>Array.from(doc.getElementsByTagName(tag)),ids=get(packageDoc,'itemref').map(x=>x.getAttribute('idref')),links=get(nav,'a').map(x=>x.getAttribute('href'))
        eq(get(packageDoc,'dc:language')[0].textContent,exportLanguage);eq(get(packageDoc,'dc:description')[0].textContent,'Synopsis QA & moon <paper>\nSecond synopsis line ✨');eq(get(packageDoc,'meta').some(x=>x.getAttribute('property')==='dcterms:modified'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(x.textContent)),true)
        eq(ids,empty?['overview']:['overview','c1','c2']);eq(links,empty?['overview.xhtml']:['overview.xhtml','chapter-1.xhtml','chapter-2.xhtml']);eq(links.every(x=>Boolean(z.file('OEBPS/'+x))),true)
        eq(overviewDoc.documentElement.getAttribute('xml:lang'),exportLanguage);eq(get(overviewDoc,'h1')[0].textContent,'Obra privada Alfa QA');eq(get(overviewDoc,'h2')[0].textContent,exportLanguage==='pt-BR'?'Resumo':'Synopsis');eq(get(overviewDoc,'p').map(x=>x.textContent),['Synopsis QA & moon <paper>','Second synopsis line ✨'])
        if(!empty){
          const xml=await z.file('OEBPS/chapter-1.xhtml').async('string'),doc=parse(xml),doc2=parse(await z.file('OEBPS/chapter-2.xhtml').async('string'))
          for(const token of ['First paragraph QA.','Last paragraph QA.','Illustration QA','Caption QA','Before note QA','After note QA'])eq(xml.includes(token),true)
          eq(get(doc,'aside').length,2);eq(get(doc,'aside').map(x=>get(x,'p').map(v=>v.textContent)),[['Before note QA & café <paper>','Second before line'],['After note QA & stars ✨','Second after line']]);eq(get(doc,'aside').map(x=>get(x,'h2')[0].textContent),exportLanguage==='pt-BR'?['Nota do autor','Nota final']:['Author’s note','End note']);eq(xml.indexOf('Before note QA')<xml.indexOf('First paragraph QA.'),true);eq(xml.indexOf('Last paragraph QA.')<xml.indexOf('After note QA'),true)
          eq(doc2.documentElement.textContent.includes('Second manuscript QA.'),true);eq(get(doc2,'aside').length,0);eq(get(doc,'img')[0].getAttribute('alt'),'Illustration QA');const img=get(doc,'img')[0].getAttribute('src');eq(Boolean(z.file('OEBPS/'+img)),true)
          if(out&&exportLanguage==='pt-BR'&&context){const proof=await context.newPage();await proof.setViewportSize({width:620,height:900});const image=await z.file('OEBPS/'+img).async('base64');for(const [name,html] of [['overview',overview],['chapter',xml.replace('src="'+img+'"','src="data:image/png;base64,'+image+'"')]]){await proof.goto('data:application/xhtml+xml;base64,'+Buffer.from(html).toString('base64'));await proof.screenshot({path:out+'/epub-proof-'+name+'.png',fullPage:true})}await proof.close();fs.copyFileSync(path,out+'/epub-synthetic-example.epub')}
        }
        eq(errors.length,0)
      }
    }
    for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
      exportMode='error';exportLanguage=width===1366?'en-US':'pt-BR';exportEmpty=false;const t=await open(width,a,'/works/'+widA+'/export',null,theme),p=t.p,shell=p.locator('.export-reference-polish')
      await shell.getByRole('heading',{name:'Não foi possível carregar a obra.'}).waitFor();eq(await shell.locator('.export-grid a').count(),0)
      await p.getByRole('button',{name:'English',exact:true}).click();await shell.getByRole('heading',{name:'Could not load the work.'}).waitFor()
      const check=async state=>{await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo({top:0,behavior:'instant'})});await p.waitForTimeout(80);await p.evaluate(axe.source);const result=await p.evaluate(async()=>await window.axe.run(document.querySelector('.export-reference-polish'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}));console.log('EXPORT AXE',width,theme,state,JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))), 'incomplete',result.incomplete.length);eq(result.violations.length,0);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);if(out){fs.mkdirSync(out,{recursive:true});await p.screenshot({path:out+'/export-'+width+'-'+theme+'-'+state+'.png',fullPage:true,animations:'disabled'})}}
      await check('error-en')
      exportMode='list';delay=true;await shell.getByRole('button',{name:'Try again'}).click();await shell.getByRole('heading',{name:'Checking work…'}).waitFor();eq(await shell.locator('.export-grid a').count(),0);await shell.getByText('Obra privada Alfa QA',{exact:true}).waitFor();delay=false
      eq(await shell.locator('.export-grid article').count(),4);for(const format of ['EPUB','PDF','DOCX','TXT']){const link=shell.getByRole('link',{name:'Export '+format,exact:true});eq(await link.getAttribute('href'),'/api/works/'+widA+'/export?format='+format.toLowerCase());eq(await link.evaluate(x=>x.getBoundingClientRect().height>=44),true)}eq(await shell.getByText('Navigate chapters in the reader’s bookmarks panel.',{exact:false}).count(),1);await check('formats-en')
      const n=reads.length;await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await shell.getByRole('link',{name:'Exportar EPUB',exact:true}).waitFor();eq(reads.length,n);eq(await shell.getByText('Capítulos navegáveis pelo painel do leitor.',{exact:false}).count(),1);await check('formats-pt')
      if(out&&width===390){const card=shell.locator('.export-grid article').first();await card.evaluate(x=>x.scrollIntoView({block:'center'}));await card.screenshot({path:out+'/export-mobile-card.png',animations:'disabled'})}
      if(width===390||width===1366){for(const format of ['EPUB','PDF','DOCX','TXT']){const [download]=await Promise.all([p.waitForEvent('download'),shell.getByRole('link',{name:'Exportar '+format,exact:true}).click()]);eq(download.suggestedFilename().endsWith('.'+format.toLowerCase()),true);eq(await download.failure(),null);await verifyFile(format,await download.path(),t.ctx);eq(await shell.locator('.export-grid a').count(),4)}}
      if(width===1366){pdfSupportedOnly=true;const [pdfDownload]=await Promise.all([p.waitForEvent('download'),shell.getByRole('link',{name:'Exportar PDF',exact:true}).click()]);eq(await pdfDownload.failure(),null);await verifyFile('PDF',await pdfDownload.path());pdfSupportedOnly=false;exportEmpty=true;const [download]=await Promise.all([p.waitForEvent('download'),shell.getByRole('link',{name:'Exportar EPUB',exact:true}).click()]);eq(await download.failure(),null);await verifyFile('EPUB',await download.path(),undefined,true);exportEmpty=false}
      await change(t,b);await shell.getByRole('heading',{name:/Somente o autor/}).waitFor();eq(await shell.locator('.export-grid a').count(),0);eq(await shell.getByText('Obra privada Alfa QA',{exact:true}).count(),0)
      await change(t,null);await p.getByRole('heading',{name:'Entre para exportar sua obra.'}).waitFor();eq(await p.locator('.export-grid a').count(),0);await t.ctx.close()
    }
    eq(writes.length,0);return
  }
  if(process.env.NOVA_QA_SCHEDULE_LOCALE==='1'){
    const fs=require('node:fs'),axe=require('axe-core'),out=process.env.NOVA_QA_SCREENSHOTS
    for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
      scheduleMode='error';scheduledDate='';const start=writes.length,t=await open(width,a,'/works/'+widA+'/schedule',null,theme,width===768?'America/New_York':width===1366?'Asia/Tokyo':'America/Cuiaba'),p=t.p,shell=p.locator('.schedule-reference-polish')
      await shell.getByRole('heading',{name:'Não foi possível carregar os capítulos.'}).waitFor();eq(await shell.locator('.schedule-list').count(),0)
      await p.getByRole('button',{name:'English',exact:true}).click();await shell.getByRole('heading',{name:'Could not load chapters.'}).waitFor()
      const check=async state=>{await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo({top:0,behavior:'instant'})});await p.waitForTimeout(80);await p.evaluate(axe.source);const result=await p.evaluate(async()=>await window.axe.run(document.querySelector('.schedule-reference-polish'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}));console.log('SCHEDULE AXE',width,theme,state,JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))), 'incomplete',result.incomplete.length);eq(result.violations.length,0);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);if(out){fs.mkdirSync(out,{recursive:true});await p.screenshot({path:out+'/schedule-'+width+'-'+theme+'-'+state+'.png',fullPage:true,animations:'disabled'})}}
      await check('error-en')
      scheduleMode='empty';await shell.getByRole('button',{name:'Try again'}).click();await shell.getByRole('heading',{name:'No chapters to schedule'}).waitFor();eq(await shell.locator('input').count(),0);await check('empty-en')
      scheduleMode='list';delay=true;await shell.getByRole('button',{name:'Refresh chapters'}).click();await shell.getByRole('heading',{name:'Loading chapters…'}).waitFor();eq(await shell.locator('input').count(),0);await shell.getByText('02 · Second chapter QA',{exact:true}).waitFor();delay=false
      eq(await shell.locator('input[type=datetime-local]').count(),3);eq(await shell.locator('.schedule-status').allTextContents(),['Draft','Scheduled','Published']);const zone=await p.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone);await shell.getByText('Device time zone: '+zone,{exact:true}).waitFor()
      const first=shell.locator('.schedule-list article').first(),second=shell.locator('.schedule-list article').nth(1),input=first.locator('input'),other=second.locator('input'),button=first.getByRole('button',{name:'Schedule',exact:true})
      await button.click();await first.getByText('Choose a valid future date and time.',{exact:true}).waitFor();eq(writes.length,start)
      await input.fill('2001-01-01T12:00');await button.click();await first.getByText('Choose a valid future date and time.',{exact:true}).waitFor();eq(writes.length,start)
      if(width===768){await input.fill('2027-03-14T02:30');await first.getByText('Invalid local time.',{exact:true}).waitFor();await button.click();await first.getByText('Choose a valid future date and time.',{exact:true}).waitFor();eq(writes.length,start)}
      const future=await p.evaluate(()=>{const d=new Date(Date.now()+86400000*30);const l=new Date(d.getTime()-d.getTimezoneOffset()*60000);return l.toISOString().slice(0,16)})
      await input.fill(future);await other.fill('2028-01-15T12:00');const expected=await input.evaluate(x=>new Date(x.value).toISOString());eq(await first.locator('.schedule-preview time').getAttribute('datetime'),expected);eq(await button.evaluate(x=>x.getBoundingClientRect().height>=44),true)
      await check('preview-en')
      const n=reads.length;await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await first.getByText('Rascunho',{exact:true}).waitFor();eq(reads.length,n);eq(await input.inputValue(),future);eq(await other.inputValue(),'2028-01-15T12:00');await check('preview-pt')
      if(out&&width===390){await first.evaluate(x=>x.scrollIntoView({block:'center'}));await first.screenshot({path:out+'/schedule-mobile-preview.png',animations:'disabled'})}
      const submit=first.getByRole('button',{name:'Agendar',exact:true});mutationError='QA failure';await submit.click();await first.getByText('Não foi possível agendar este capítulo.',{exact:true}).waitFor();eq(await input.inputValue(),future);eq(await other.inputValue(),'2028-01-15T12:00');eq(writes.length,start+1);eq(writes.at(-1).body.publish_at,expected);eq(writes.at(-1).body.target_chapter,cid)
      mutationError=null;writeDelay=true;await submit.click();await p.waitForFunction(()=>document.querySelector('.schedule-list article button')?.disabled===true);eq(await submit.isEnabled(),false);await first.getByText('Publicação agendada.',{exact:true}).waitFor();writeDelay=false
      eq(writes.length,start+2);eq(writes.at(-1).actor,a);eq(await input.inputValue(),'');eq(await other.inputValue(),'2028-01-15T12:00');eq(await first.locator('.schedule-chapter-copy time').getAttribute('datetime'),expected);await check('scheduled-pt')
      await change(t,b);await shell.getByRole('heading',{name:/Somente o autor/}).waitFor();eq(await shell.locator('input').count(),0);eq(writes.length,start+2);await t.ctx.close()
    }
    eq(writes.length,8);return
  }
  if(process.env.NOVA_QA_VERSIONS_LOCALE==='1'){
    const fs=require('node:fs'),axe=require('axe-core'),out=process.env.NOVA_QA_SCREENSHOTS
    for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
      versionMode='error';const start=writes.length,t=await open(width,a,'/works/'+widA+'/versions',null,theme),p=t.p,shell=p.locator('.version-reference-polish')
      await shell.getByRole('heading',{name:'Não foi possível carregar o histórico.'}).waitFor();eq(await shell.locator('.version-overview').count(),0);eq(await shell.locator('.version-chapter').count(),0)
      await p.getByRole('button',{name:'English',exact:true}).click();await shell.getByRole('heading',{name:'Could not load version history.'}).waitFor()
      const check=async state=>{await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo({top:0,behavior:'instant'})});await p.waitForTimeout(80);await p.evaluate(axe.source);const result=await p.evaluate(async()=>await window.axe.run(document.querySelector('.version-reference-polish'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}));console.log('VERSION AXE',width,theme,state,JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))), 'incomplete',result.incomplete.length);eq(result.violations.length,0);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);if(out){fs.mkdirSync(out,{recursive:true});await p.screenshot({path:out+'/versions-'+width+'-'+theme+'-'+state+'.png',fullPage:true,animations:'disabled'})}}
      await check('error-en')
      versionMode='empty';await shell.getByRole('button',{name:'Try again'}).click();await shell.getByRole('heading',{name:'No saved versions'}).waitFor();eq(await shell.locator('.version-overview strong').allTextContents(),['0','0']);await check('empty-en')
      versionMode='list';delay=true;await shell.getByRole('button',{name:'Refresh history'}).click();await shell.getByRole('heading',{name:'Loading versions…'}).waitFor();eq(await shell.locator('.version-chapter').count(),0);await shell.getByRole('heading',{name:'Chapter 2: Moon chapter QA'}).waitFor();delay=false
      eq(await shell.locator('.version-overview strong').allTextContents(),['2','3']);eq(await shell.locator('.version-chapter article').count(),3);await shell.getByText('1,234 words · Draft',{exact:true}).waitFor();await shell.getByText('1 word · Published',{exact:true}).waitFor();await shell.getByText('5,678 words · Scheduled',{exact:true}).waitFor()
      await check('list-en')
      const n=reads.length;await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await shell.getByText('1.234 palavras · Rascunho',{exact:true}).waitFor();eq(reads.length,n);await check('list-pt')
      if(out&&width===390){const card=shell.locator('.version-chapter article').first();await card.evaluate(x=>x.scrollIntoView({block:'center'}));await card.screenshot({path:out+'/versions-mobile-card.png',animations:'disabled'})}
      const restore=shell.getByRole('button',{name:'Restaurar',exact:true}).first();await restore.click();const d=p.getByRole('dialog');await d.getByRole('heading',{name:'Restaurar esta versão?'}).waitFor();eq(await d.getByRole('button',{name:'Cancelar'}).evaluate(x=>document.activeElement===x),true);if(out)await p.screenshot({path:out+'/versions-'+width+'-'+theme+'-confirmation.png',animations:'disabled'})
      await p.keyboard.press('Escape');await d.waitFor({state:'detached'});eq(writes.length,start);eq(await restore.isEnabled(),true);await p.waitForFunction(()=>document.activeElement?.textContent==='Restaurar');eq(await restore.evaluate(x=>document.activeElement===x),true)
      mutationError='QA failure';await restore.click();await d.getByRole('button',{name:'Restaurar versão',exact:true}).click();await shell.getByText('Não foi possível restaurar esta versão.',{exact:true}).waitFor();eq(writes.length,start+1);eq(await shell.locator('.version-chapter article').count(),3);eq(writes.at(-1).body.target_version,did)
      mutationError=null;await restore.click();await d.getByRole('button',{name:'Restaurar versão',exact:true}).click();await shell.getByText('Versão restaurada.',{exact:true}).waitFor();await restore.waitFor();eq(writes.length,start+2);eq(writes.at(-1).actor,a);eq(await shell.locator('.version-chapter article').count(),3)
      await restore.click();await d.waitFor();await change(t,b);await shell.getByRole('heading',{name:/Somente o autor/}).waitFor();eq(await d.count(),0);eq(await shell.locator('.version-chapter').count(),0);eq(writes.length,start+2);await t.ctx.close()
    }
    eq(writes.length,8);return
  }
  if(process.env.NOVA_QA_STUDIO_LOCALE==='1'){
    const fs=require('node:fs'),axe=require('axe-core'),out=process.env.NOVA_QA_SCREENSHOTS
    for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
      dashboardMode='error';writerHomeMode='error';studioDraftTitle='';studioDuplicate=false
      const t=await open(width,a,'/dashboard',null,theme),p=t.p,shell=p.locator('.studio-page'),start=writes.length
      await shell.getByRole('heading',{name:'Não foi possível carregar o Creator Studio.'}).waitFor();eq(await shell.locator('.studio-metric-grid').count(),0);eq(await shell.locator('.studio-tabs').count(),0)
      await p.getByRole('button',{name:'English',exact:true}).click();await shell.getByRole('heading',{name:'Could not load Creator Studio.'}).waitFor()
      const check=async state=>{await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo({top:0,behavior:'instant'})});await p.waitForTimeout(80);await p.evaluate(axe.source);const result=await p.evaluate(async()=>await window.axe.run(document.querySelector('.studio-page'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}));console.log('STUDIO AXE',width,theme,state,JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))), 'incomplete',result.incomplete.length);eq(result.violations.length,0);if(out){fs.mkdirSync(out,{recursive:true});await p.screenshot({path:out+'/studio-'+width+'-'+theme+'-'+state+'.png',fullPage:true,animations:'disabled'})}}
      await check('error-en')
      dashboardMode='list';await shell.getByRole('button',{name:'Try again'}).click();await shell.getByRole('heading',{name:'Drafts unavailable'}).waitFor();eq(await shell.locator('.studio-metric-grid article').count(),6)
      eq(await shell.locator('.studio-metric-grid article strong').nth(1).innerText(),'1,234')
      eq(await shell.locator('.studio-metric-grid article strong').nth(2).innerText(),'2,500')
      eq(await shell.locator('.studio-tabs button').nth(2).locator('span').innerText(),'—')
      eq(await shell.locator('.studio-resume').getByRole('link',{name:/Start writing/}).count(),0)
      await shell.locator('.studio-tabs button').nth(2).click();await shell.getByRole('heading',{name:'Could not load your drafts.'}).waitFor();eq(await shell.locator('.studio-draft-grid').count(),0)
      await check('draft-error-en')
      writerHomeMode='empty';await shell.getByRole('button',{name:'Refresh drafts'}).click();await shell.getByRole('heading',{name:'No cloud drafts'}).waitFor();eq(await shell.locator('.studio-tabs button').nth(2).locator('span').innerText(),'0')
      writerHomeMode='studio';await shell.getByRole('button',{name:'Refresh drafts'}).click();const card=shell.locator('.studio-draft-card').first();await card.waitFor()
      eq(await card.getByText('DRAFT · 1 chapter',{exact:true}).count(),1);eq(await card.getByText(/1,234 words/).count(),1)
      eq(await card.getByRole('button',{name:'Rename',exact:true}).evaluate(el=>el.getBoundingClientRect().height>=44),true)
      await check('drafts-en')
      const del=card.getByRole('button',{name:'Delete',exact:true});await del.click();const confirmDialog=p.getByRole('dialog');await confirmDialog.waitFor();eq(await confirmDialog.getByRole('heading',{name:/Delete/}).count(),1);eq(await confirmDialog.getByRole('button',{name:'Cancel'}).evaluate(el=>el===document.activeElement),true)
      await confirmDialog.getByRole('button',{name:'Cancel'}).click();eq(writes.length,start);eq(await card.count(),1);await p.waitForFunction(el=>el===document.activeElement,await del.elementHandle());eq(await del.evaluate(el=>el===document.activeElement),true)
      p.once('dialog',async d=>{eq(d.message(),'New draft title:');await d.dismiss()});await card.getByRole('button',{name:'Rename',exact:true}).click();eq(writes.length,start)
      mutationError='QA unavailable';p.once('dialog',async d=>await d.accept('Renamed QA'));await card.getByRole('button',{name:'Rename',exact:true}).click();await shell.getByRole('alert').filter({hasText:'Could not rename the draft.'}).waitFor();eq(await card.getByRole('heading',{name:/Rascunho privado/}).count(),1);eq(writes.at(-1).body.next_title,'Renamed QA');mutationError=null
      p.once('dialog',async d=>await d.accept('Renamed QA'));await card.getByRole('button',{name:'Rename',exact:true}).click();await card.getByRole('heading',{name:'Renamed QA'}).waitFor();eq(writes.length,start+2)
      await card.getByRole('button',{name:'Duplicate',exact:true}).click();await p.getByRole('dialog',{name:'Copy created'}).waitFor();await p.getByRole('dialog').getByRole('button',{name:'Cancel'}).click();eq(await shell.locator('.studio-draft-card').count(),2);eq(writes.length,start+3)
      mutationError='QA unavailable';await card.getByRole('button',{name:'Delete',exact:true}).click();await p.getByRole('dialog').getByRole('button',{name:'Delete draft'}).click();await shell.getByRole('alert').filter({hasText:'Could not delete the draft.'}).waitFor();eq(await shell.locator('.studio-draft-card').count(),2);eq(writes.at(-1).body.target_draft,did);mutationError=null
      await card.getByRole('button',{name:'Delete',exact:true}).click();await p.getByRole('dialog').getByRole('button',{name:'Delete draft'}).click();await shell.locator('.studio-draft-card').getByRole('heading',{name:'Cópia QA'}).waitFor();await p.waitForFunction(()=>document.querySelectorAll('.studio-draft-card').length===1);eq(await shell.locator('.studio-draft-card').count(),1);eq(writes.length,start+5)
      if(out&&width===390){await shell.locator('.studio-draft-card').first().evaluate(el=>el.scrollIntoView({block:'center'}));await shell.locator('.studio-draft-card').first().screenshot({path:out+'/studio-390-dark-draft-card.png',animations:'disabled'})}

      await shell.locator('.studio-tabs button').nth(1).click();await shell.locator('.studio-work-row').waitFor();eq(await shell.locator('.studio-work-numbers').textContent().then(x=>x.includes('1,234 words')),true)
      const search=shell.locator('.studio-search input');await search.fill('not found');await shell.locator('.studio-empty').waitFor();eq(await shell.locator('.studio-work-row').count(),0);await search.fill('');await shell.locator('.studio-work-row').waitFor()
      await check('works-en')
      await shell.locator('.studio-tabs button').nth(3).click();eq(await shell.getByRole('link',{name:'Comment center'}).getAttribute('href'),'/dashboard/comments');await check('activity-en')
      await shell.locator('.studio-tabs button').nth(0).click();await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await shell.getByRole('heading',{name:'Olá, Autor Alfa.'}).waitFor();eq(await shell.locator('.studio-metric-grid article strong').nth(1).innerText(),'1.234')
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await check('overview-pt')
      await t.ctx.close()
    }
    console.log('Creator Studio locale/availability assertions:',checks);return
  }
  if(process.env.NOVA_QA_CREATOR_COMMENTS==='1'){
    const fs=require('node:fs'),axe=require('axe-core'),out=process.env.NOVA_QA_SCREENSHOTS
    for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
      commentsMode='normal';const t=await open(width,a,'/dashboard/comments',null,theme),p=t.p,shell=p.locator('.creator-comments-v49'),list=shell.locator('.creator-comments-list'),rows=list.locator('article'),first=rows.nth(0),second=rows.nth(1)
      await first.waitFor();eq(await rows.count(),2);eq(await shell.getByRole('searchbox',{name:'Buscar comentários'}).count(),1)
      eq(await first.getByRole('button',{name:'Responder',exact:true}).evaluate(el=>el.getBoundingClientRect().height>=44),true)
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      const start=writes.length,readsBefore=reads.filter(r=>r.type==='comments').length
      await first.getByRole('button',{name:'Responder',exact:true}).click();await p.waitForFunction(el=>el===document.activeElement,await first.getByLabel('Sua resposta').elementHandle());eq(await first.getByLabel('Sua resposta').evaluate(el=>el===document.activeElement),true);await first.getByLabel('Sua resposta').fill('Resposta A QA')
      await second.getByRole('button',{name:'Responder',exact:true}).click();await second.getByLabel('Sua resposta').fill('Resposta B QA')
      eq(await first.getByText('Rascunho nesta sessão').count(),1)
      await first.getByRole('button',{name:'Responder',exact:true}).click();eq(await first.getByLabel('Sua resposta').inputValue(),'Resposta A QA')
      await shell.getByRole('searchbox',{name:'Buscar comentários'}).fill('Segundo comentário')
      eq(await rows.count(),1);await shell.getByRole('searchbox',{name:'Buscar comentários'}).fill('');eq(await first.getByLabel('Sua resposta').inputValue(),'Resposta A QA')
      await first.getByLabel('Sua resposta').press('Escape');await p.waitForFunction(el=>el===document.activeElement,await first.getByRole('button',{name:'Responder',exact:true}).elementHandle());eq(await first.getByText('Rascunho nesta sessão').count(),1);eq(await first.getByRole('button',{name:'Responder',exact:true}).evaluate(el=>el===document.activeElement),true)
      await first.getByRole('button',{name:'Responder',exact:true}).click()
      await p.getByRole('button',{name:'English',exact:true}).click();eq(await first.getByLabel('Your reply').inputValue(),'Resposta A QA')
      eq(await shell.getByRole('heading',{name:'All comments in one place.'}).count(),1)
      eq(await second.getByText('Session draft').count(),1);eq(reads.filter(r=>r.type==='comments').length,readsBefore);eq(writes.length,start)
      if(theme==='dark')eq(await p.getByRole('button',{name:'English',exact:true}).evaluate(el=>getComputedStyle(el).color),'rgb(33, 19, 27)')
      const check=async state=>{await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo({top:0,behavior:'instant'})});await p.waitForTimeout(80);await p.evaluate(axe.source);const result=await p.evaluate(async()=>await window.axe.run(document.querySelector('.creator-comments-v49'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}));console.log('COMMENTS AXE',width,theme,state,JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))), 'incomplete',result.incomplete.length);eq(result.violations.length,0);if(out){fs.mkdirSync(out,{recursive:true});await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0)});await p.screenshot({path:out+'/comments-'+width+'-'+theme+'-'+state+'.png',fullPage:true,animations:'disabled'})}}
      await check('en')
      if(out&&width===390){await first.evaluate(el=>el.scrollIntoView({block:'center'}));await first.screenshot({path:out+'/comments-390-dark-card.png',animations:'disabled'})}
      await first.getByLabel('Your reply').fill('x'.repeat(10001));eq(await first.getByRole('button',{name:'Reply',exact:true}).isDisabled(),true);await first.getByLabel('Your reply').fill('Resposta A QA')
      mutationError='QA unavailable';await first.getByRole('button',{name:'Reply',exact:true}).click()
      await shell.getByRole('alert').filter({hasText:'Your draft has been preserved.'}).waitFor();eq(await first.getByLabel('Your reply').inputValue(),'Resposta A QA');eq(writes.length,start+1);eq(writes.at(-1).body.target_comment,cid);eq(writes.at(-1).body.reply_body,'Resposta A QA')
      await check('failed-reply-en')
      mutationError=null;writeDelay=true;const replyButton=first.getByRole('button',{name:'Reply',exact:true});await replyButton.click();await first.getByRole('button',{name:'Sending…'}).waitFor();eq(await first.getByRole('button',{name:'Sending…'}).isDisabled(),true)
      await second.getByRole('button',{name:'Reply',exact:true}).click();eq(await second.getByLabel('Your reply').inputValue(),'Resposta B QA');eq(await second.getByRole('button',{name:'Sending…'}).isDisabled(),true)
      await second.getByLabel('Your reply').fill('Resposta B atualizada QA');await shell.getByText('Reply published.',{exact:true}).waitFor();await second.getByLabel('Your reply').waitFor();eq(await second.getByLabel('Your reply').inputValue(),'Resposta B atualizada QA');eq(await first.getByText('Session draft').count(),0);eq(writes.length,start+2);writeDelay=false
      // Successful send of an unchanged draft clears only that snapshot;
      // edits performed while a request is pending remain in memory.
      writeDelay=true;await second.getByRole('button',{name:'Reply',exact:true}).click();await second.getByLabel('Your reply').fill('Nova edição durante envio QA')
      await second.getByLabel('Your reply').waitFor();await shell.getByText('Reply published.',{exact:true}).waitFor();await second.getByRole('button',{name:'Reply',exact:true}).waitFor()
      eq(await second.getByLabel('Your reply').inputValue(),'Nova edição durante envio QA');eq(writes.length,start+3);eq(writes.at(-1).body.target_comment,did);eq(writes.at(-1).body.reply_body,'Resposta B atualizada QA');writeDelay=false
      await shell.getByRole('searchbox',{name:'Search comments'}).fill('not found');await shell.getByRole('heading',{name:'No matching comments.'}).waitFor();await shell.getByRole('button',{name:'Clear search'}).click();eq(await second.getByLabel('Your reply').inputValue(),'Nova edição durante envio QA')
      commentsMode='error';delay=true;await shell.getByRole('button',{name:'Refresh',exact:true}).click();await shell.getByRole('heading',{name:'Loading conversations…'}).waitFor();await shell.getByText('Could not load your comments.',{exact:true}).waitFor();eq(await rows.count(),0);delay=false
      await check('load-error-en')
      commentsMode='empty';await shell.getByRole('button',{name:'Try again'}).click();await shell.getByRole('heading',{name:'No comments yet.'}).waitFor();eq(await rows.count(),0)
      await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await shell.getByRole('heading',{name:'Nenhum comentário ainda.'}).waitFor();await check('empty-pt')
      commentsMode='normal';await shell.getByRole('button',{name:'Atualizar',exact:true}).click();await second.getByLabel('Sua resposta').waitFor();eq(await second.getByLabel('Sua resposta').inputValue(),'Nova edição durante envio QA')
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await check('pt')
      await t.ctx.close()
    }
    console.log('Creator comments locale/reply assertions:',checks);return
  }
  if(process.env.NOVA_QA_ANALYTICS_LOCALE==='1'){
    const fs=require('node:fs'),axe=require('axe-core'),out=process.env.NOVA_QA_SCREENSHOTS
    for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
      analyticsMode='list';const t=await open(width,a,'/dashboard/analytics',null,theme),p=t.p,shell=p.locator('.analytics-page'),chart=shell.locator('.analytics-chart'),kpis=shell.locator('.analytics-kpis')
      await chart.locator('article').first().waitFor();eq(await chart.locator('article').count(),3)
      eq(await kpis.locator('strong').allTextContents().then(x=>x.join('|')),'3.750|3|133%')
      eq(await chart.locator('.analytics-retention b').allTextContents().then(x=>x.join('|')),'100%|200%|100%')
      eq(await chart.locator('.analytics-bar i').evaluateAll(els=>els.map(el=>el.style.width).join('|')),'50%|100%|0%')
      eq(await shell.locator('.analytics-source-row').count(),2)
      eq(await shell.locator('.analytics-source-row span').allTextContents().then(x=>x.join('|')),'3.000|750')
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      eq(await chart.getByLabel('Obra',{exact:true}).evaluate(el=>el.getBoundingClientRect().height>=44),true)
      const readsBefore=reads.filter(r=>r.type==='analytics').length
      await chart.getByLabel('Obra',{exact:true}).selectOption(widA)
      eq(await chart.locator('article').count(),2)
      await chart.getByLabel('Ordenar por').selectOption('hits');eq(await chart.locator('article').first().getByText('Cap. 2 · Capítulo 2 QA').count(),1)
      await chart.getByLabel('Ordenar por').selectOption('retention');eq(await chart.locator('article').first().locator('.analytics-retention b').innerText(),'200%')
      await p.getByRole('button',{name:'English',exact:true}).click()
      eq(await shell.getByRole('heading',{name:'Chapter analytics'}).count(),1);if(theme==='dark')eq(await p.getByRole('button',{name:'English',exact:true}).evaluate(el=>getComputedStyle(el).color),'rgb(33, 19, 27)')
      eq(await chart.getByLabel('Work',{exact:true}).inputValue(),widA)
      eq(await chart.getByLabel('Sort by').inputValue(),'retention')
      eq(await chart.locator('article').count(),2)
      eq(await kpis.locator('strong').allTextContents().then(x=>x.join('|')),'3,750|3|133%')
      eq(await shell.locator('.analytics-source-row span').allTextContents().then(x=>x.join('|')),'3,000|750')
      eq(await chart.locator('article').getByText('Métrica privada Alfa QA',{exact:true}).count(),2)
      eq(reads.filter(r=>r.type==='analytics').length,readsBefore)
      await chart.getByLabel('Work',{exact:true}).selectOption('');await chart.getByLabel('Sort by').selectOption('default')
      eq(await chart.locator('article').count(),3);eq(await chart.getByText('Ch. 1 · Untitled',{exact:true}).count(),1)
      const check=async state=>{await p.evaluate(axe.source);const result=await p.evaluate(async()=>await window.axe.run(document.querySelector('.analytics-page'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}));console.log('ANALYTICS AXE',width,theme,state,JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))), 'incomplete',result.incomplete.length);eq(result.violations.length,0);if(out){fs.mkdirSync(out,{recursive:true});await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0)});await p.screenshot({path:out+'/analytics-'+width+'-'+theme+'-'+state+'.png',fullPage:true,animations:'disabled'})}}
      await check('en')
      analyticsMode='error';delay=true;await chart.getByRole('button',{name:'Refresh'}).click();await shell.getByRole('status').filter({hasText:'Loading analytics'}).waitFor();eq(await kpis.count(),0);await shell.getByRole('heading',{name:'Could not load your analytics.'}).waitFor();eq(await kpis.count(),0);eq(await chart.count(),0);delay=false
      await check('error-en')
      analyticsMode='empty';await shell.getByRole('button',{name:'Try again'}).click();await shell.getByRole('heading',{name:'No measured chapters yet'}).waitFor();eq(await kpis.locator('strong').allTextContents().then(x=>x.join('|')),'0|0|—');eq(await shell.getByText('No traffic sources recorded yet.').count(),1)
      await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await shell.getByRole('heading',{name:'Sem capítulos medidos ainda'}).waitFor();await check('empty-pt')
      analyticsMode='list';await chart.getByRole('button',{name:'Atualizar'}).click();await chart.locator('article').first().waitFor();eq(await chart.locator('article').count(),3);await check('pt')
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await t.ctx.close()
    }
    analyticsMode='normal';eq(writes.length,0);console.log('Analytics locale/metric/refresh assertions:',checks);return
  }
  if(process.env.NOVA_QA_WRITER_HOME==='1'){
    const fs=require('node:fs'),axe=require('axe-core'),out=process.env.NOVA_QA_SCREENSHOTS
    const key='archive-nova:writer:draft:v1',local={version:1,title:'LOCAL PRIVATE QA',chapterTitle:'LOCAL CHAPTER QA',content:'<p>LOCAL TEXT QA</p>',updatedAt:new Date(0).toISOString()}
    for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
      writerHomeMode='list';const t=await open(width,a,'/write',{key,value:local},theme),p=t.p,shell=p.locator('.writer-home-v49'),grid=shell.locator('.writer-home-draft-grid'),start=writes.length
      await grid.locator('article').first().waitFor();eq(await grid.locator('article').count(),2)
      eq(await shell.getByRole('navigation',{name:'Ferramentas do autor'}).getByRole('link').count(),4);eq(await shell.getByRole('link',{name:'Archive Nova',exact:true}).isVisible(),true)
      eq(await shell.getByRole('navigation',{name:'Ferramentas do autor'}).getByRole('link',{name:'Capas'}).isVisible(),true)
      eq(await shell.locator('.writer-home-local-copy').innerText().then(x=>x.includes('LOCAL PRIVATE QA')),false)
      eq(await grid.getByText('1.234',{exact:true}).count(),1)
      const search=shell.getByRole('searchbox',{name:'Buscar rascunhos'})
      await search.fill('moon');eq(await grid.locator('article').count(),1);eq(await grid.getByRole('heading',{name:'Obra sem título'}).count(),1)
      await p.getByRole('button',{name:'English',exact:true}).click()
      eq(await shell.getByRole('searchbox',{name:'Search drafts'}).inputValue(),'moon')
      eq(await grid.getByRole('heading',{name:'Untitled work'}).count(),1);eq(await grid.getByText('2,345',{exact:true}).count(),1)
      eq(await grid.getByText('Moon chapter QA',{exact:true}).count(),1)
      await shell.getByRole('searchbox',{name:'Search drafts'}).fill('no-match')
      await shell.getByRole('heading',{name:'No matching drafts.'}).waitFor();eq(await grid.count(),0)
      await shell.getByRole('button',{name:'Clear search'}).click();eq(await grid.locator('article').count(),2)
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      eq(await shell.getByRole('button',{name:'+ New draft'}).evaluate(el=>el.getBoundingClientRect().height>=44),true)
      eq(await shell.getByRole('navigation',{name:'Author tools'}).getByRole('link').last().evaluate(el=>el.getBoundingClientRect().height>=44),true)
      const check=async state=>{await p.evaluate(axe.source);const result=await p.evaluate(async()=>await window.axe.run(document.querySelector('.writer-home-v49'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}));console.log('WRITER HOME AXE',width,theme,state,JSON.stringify(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))), 'incomplete',result.incomplete.length);eq(result.violations.length,0);if(out){fs.mkdirSync(out,{recursive:true});await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0)});await p.screenshot({path:out+'/writer-home-'+width+'-'+theme+'-'+state+'.png',fullPage:true,animations:'disabled'})}}
      await check('projects-en')
      const copy=shell.locator('.writer-home-local-copy button')
      await copy.click();const dialog=p.getByRole('dialog',{name:'Import a copy from this browser?'});await dialog.waitFor();eq(await dialog.getByRole('button',{name:'Cancel'}).evaluate(el=>el===document.activeElement),true)
      await dialog.getByRole('button',{name:'Cancel'}).click();eq(writes.length,start);eq(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).content,key),local.content)
      mutationError='QA_ERROR';await copy.click();await dialog.getByRole('button',{name:'Import to my account'}).click();await shell.getByRole('alert').filter({hasText:'Your local text is still preserved.'}).waitFor()
      eq(writes.length,start+1);eq(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).content,key),local.content);mutationError=null
      writerHomeMode='error';await shell.locator('.writer-home-drafts>header button').click();await shell.getByRole('heading',{name:'Could not load your drafts right now.'}).waitFor();eq(await shell.getByText('No drafts in the cloud yet.',{exact:true}).count(),0);eq(await grid.count(),0);eq(await shell.locator('.writer-home-pulse article strong').first().innerText(),'—')
      await check('error-en')
      writerHomeMode='empty';await shell.getByRole('button',{name:'Try again'}).click();await shell.locator('.writer-home-empty').waitFor();eq(await shell.getByRole('alert').filter({hasText:'Could not load'}).count(),0)
      await p.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await shell.getByText('Nenhum rascunho na nuvem ainda.',{exact:true}).waitFor();eq(await shell.locator('.writer-home-pulse article strong').first().innerText(),'0');await check('empty-pt')
      writerHomeMode='list';await shell.locator('.writer-home-drafts>header button').click();await grid.locator('article').first().waitFor();eq(await grid.locator('article').count(),2);await p.locator('.writer-home-drafts').scrollIntoViewIfNeeded();await check('projects-pt')
      await t.ctx.close()
    }
    console.log('Writer Home assertions:',checks);return
  }
  if(process.env.NOVA_QA_TAXONOMY_PICKER==='1'){
    for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
      const t=await open(width,a,'/works/'+widA+'/manage',null,theme),p=t.p,shell=p.locator('.manage-page')
      await shell.getByLabel('Título',{exact:true}).waitFor();const before=writes.length
      const fandom=shell.getByRole('combobox',{name:'Fandoms',exact:true}),fgroup=shell.locator('.taxonomy-field').first(),tag=shell.getByRole('combobox',{name:'Tags',exact:true}),tgroup=shell.locator('.taxonomy-field').nth(1)
      eq(await fandom.getAttribute('aria-expanded'),'false');eq(await fgroup.locator('.taxonomy-chip').count(),1)
      const slowBefore=reads.filter(r=>r.type==='taxonomy'&&r.q.includes('slow')).length;await fandom.fill('slow');await p.waitForFunction(()=>document.querySelector('.taxonomy-field')?.textContent.includes('Buscando sugestões'))
      for(let i=0;i<40&&reads.filter(r=>r.type==='taxonomy'&&r.q.includes('slow')).length===slowBefore;i++)await sleep(25);eq(reads.filter(r=>r.type==='taxonomy'&&r.q.includes('slow')).length,slowBefore+1)
      await fandom.fill('star');const first=fgroup.getByRole('option',{name:/Star Archive QA/});await first.waitFor()
      await sleep(950);eq(await fgroup.getByRole('option',{name:/Slow response QA/}).count(),0);eq(await first.count(),1)
      await fandom.press('ArrowDown');eq(await first.getAttribute('aria-selected'),'true');eq(await fandom.getAttribute('aria-activedescendant'),await first.getAttribute('id'))
      await fandom.press('Enter');eq(await fgroup.locator('.taxonomy-chip').count(),2);eq(await fandom.inputValue(),'');eq(await fandom.getAttribute('aria-expanded'),'false')
      await fandom.fill('star archive qa');await fandom.press('Enter');eq(await fgroup.locator('.taxonomy-chip').count(),2);eq(await fgroup.getByText('Este nome já está selecionado.',{exact:true}).count(),1)
      await fandom.press('Escape');eq(await fandom.getAttribute('aria-expanded'),'false')
      await shell.getByRole('button',{name:'English',exact:true}).click();await fgroup.getByRole('button',{name:'Remove Star Archive QA',exact:true}).waitFor();eq(await fandom.inputValue(),'star archive qa');eq(await fgroup.locator('.taxonomy-chip').count(),2)
      await tag.fill('moon');await tgroup.getByRole('option',{name:/Moon Anthology QA/}).waitFor();await tag.press('ArrowDown');await tag.press('Enter');eq(await tgroup.locator('.taxonomy-chip').count(),1)
      await tag.fill('error');await tgroup.getByText('Suggestions unavailable. You can still enter a name.',{exact:true}).waitFor();await tag.press('Enter');eq(await tgroup.locator('.taxonomy-chip').count(),2)
      const long='Fictional fandom '+ 'longlabel'.repeat(19);await fandom.fill(long);await fandom.press('Enter');eq(await fgroup.locator('.taxonomy-chip').count(),3)
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      await fandom.fill('star');await fgroup.getByRole('option',{name:/Star Tales QA/}).waitFor();await fandom.press('ArrowDown')
      if(process.env.NOVA_QA_SCREENSHOTS){await shell.locator('.manage-taxonomy').screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'taxonomy-picker-'+width+'-'+theme+'.png')})}
      await p.addScriptTag({content:require('axe-core').source});const result=await p.evaluate(()=>axe.run('.manage-taxonomy',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));console.log(JSON.stringify({width,theme,violations:result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:result.incomplete.length}));eq(result.violations.length,0)
      await shell.getByLabel('Title',{exact:true}).focus();eq(await fandom.getAttribute('aria-expanded'),'false')
      await fgroup.getByRole('button',{name:'Remove '+long,exact:true}).click();eq(await fgroup.locator('.taxonomy-chip').count(),2)
      await tag.fill('');await tag.press('Backspace');eq(await tgroup.locator('.taxonomy-chip').count(),1)
      await shell.getByRole('button',{name:'Português (Brasil)',exact:true}).click();eq(await fgroup.getByRole('button',{name:'Remover Star Archive QA',exact:true}).count(),1);eq(writes.length,before)
      if(process.env.NOVA_QA_SCREENSHOTS){await fandom.fill('star');await fgroup.getByRole('option',{name:/Star Tales QA/}).waitFor();await fandom.press('ArrowDown');await shell.locator('.manage-taxonomy').screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'taxonomy-normal-'+width+'-'+theme+'.png')})}

      await t.ctx.close()
    }console.log('Taxonomy picker locale, async and keyboard assertions:',checks);return
  }
  if(process.env.NOVA_QA_RICH_LOCALE==='1'){
    for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
      const t=await open(width,a,'/works/'+widA+'/manage',null,theme),p=t.p,shell=p.locator('.manage-page')
      await shell.getByLabel('Título',{exact:true}).waitFor();const before=writes.length
      await shell.locator('.manage-sidebar nav button').nth(1).click()
      await shell.getByRole('button',{name:/Novo capítulo/}).click()
      const field=shell.locator('.new-chapter-card .manage-rich-editor'),pt=field.getByRole('textbox',{name:'Texto formatado'}),more=field.getByRole('button',{name:'Mais formatações',exact:true}),group=field.locator('.manage-rich-more')
      await pt.waitFor();eq(await field.getByRole('combobox',{name:'Fonte',exact:true}).count(),1);eq(await field.getByRole('button',{name:'Inserir imagem',exact:true}).count(),1);eq(await group.isVisible(),false);eq(await more.getAttribute('aria-expanded'),'false')
      await more.focus();await more.press('Enter');eq(await more.getAttribute('aria-expanded'),'true');eq(await group.isVisible(),true)
      const strike=group.getByRole('button',{name:'Tachado S',exact:true});await strike.focus();await strike.press('Escape');eq(await group.isVisible(),false);eq(await more.evaluate(el=>el===document.activeElement),true)
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      eq(await pt.locator('p.is-editor-empty').getAttribute('data-placeholder'),'Escreva o novo capítulo…')
      await shell.getByRole('button',{name:'English',exact:true}).click()
      const blank=field.getByRole('textbox',{name:'Rich text',exact:true});await blank.waitFor();eq(await blank.locator('p.is-editor-empty').getAttribute('data-placeholder'),'Write the new chapter…')
      await shell.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await pt.waitFor()
      if(process.env.NOVA_QA_SCREENSHOTS)await field.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'rich-collapsed-'+width+'-'+theme+'.png')})
      await field.getByRole('textbox',{name:'Texto formatado'}).fill('Fictional manuscript QA')
      await pt.press('Control+a');await field.getByRole('button',{name:'Negrito B',exact:true}).click()
      await pt.locator('strong').waitFor();eq(await pt.locator('strong').innerText(),'Fictional manuscript QA')
      await shell.getByRole('button',{name:'English',exact:true}).click()
      const en=field.getByRole('textbox',{name:'Rich text',exact:true});await en.waitFor();eq(await en.locator('strong').innerText(),'Fictional manuscript QA')
      eq(await field.getByRole('combobox',{name:'Font',exact:true}).count(),1);eq(await field.getByRole('button',{name:'Insert image',exact:true}).count(),1)
      const moreEN=field.getByRole('button',{name:'More formatting',exact:true});await moreEN.click();eq(await moreEN.getAttribute('aria-expanded'),'true')
      eq(await group.getByRole('button',{name:'Strikethrough S',exact:true}).count(),1)
      await group.getByRole('button',{name:'Undo ↶',exact:true}).click();eq(await en.locator('strong').count(),0);eq(await en.innerText(),'Fictional manuscript QA')
      await group.getByRole('button',{name:'Redo ↷',exact:true}).click();await en.locator('strong').waitFor();eq(await en.locator('strong').innerText(),'Fictional manuscript QA')
      for(const button of await field.locator('.manage-rich-toolbar button:visible').all())eq((await button.boundingBox()).height>=44,true)
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      if(process.env.NOVA_QA_SCREENSHOTS){await p.evaluate(()=>document.activeElement?.blur());await field.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'rich-editor-'+width+'-'+theme+'.png')})}
      await p.addScriptTag({content:require('axe-core').source});const richAudit=await p.evaluate(()=>axe.run('.new-chapter-card .manage-rich-editor',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));console.log(JSON.stringify({width,theme,violations:richAudit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:richAudit.incomplete.length}));eq(richAudit.violations.length,0)
      const existing=shell.locator('.chapter-manager-card').first().locator('.manage-rich-editor');eq(await existing.getByRole('textbox',{name:'Rich text'}).innerText(),'Texto privado Alfa QA')
      await shell.getByRole('button',{name:'Português (Brasil)',exact:true}).click();await pt.waitFor();eq(await pt.locator('strong').innerText(),'Fictional manuscript QA');eq(writes.length,before)
      await t.ctx.close()
    } console.log('Shared rich editor locale and formatting assertions:',checks);return
  }
  if(process.env.NOVA_QA_MANAGE_LOCALE==='1'){
    for(const [width,theme] of [[320,'light'],[390,'dark'],[768,'light'],[1366,'dark']]){
      const t=await open(width,a,'/works/'+widA+'/manage',null,theme),p=t.p,shell=p.locator('.manage-page')
      await shell.getByLabel('Título',{exact:true}).waitFor()
      await sleep(350);const before=writes.length, initialReads=reads.filter(r=>r.type==='chapters').length
      const title=shell.getByLabel('Título',{exact:true})
      await title.fill('Título fictício QA')
      await shell.getByRole('button',{name:'English',exact:true}).click()
      await shell.getByLabel('Title',{exact:true}).waitFor()
      eq(await shell.getByLabel('Title',{exact:true}).inputValue(),'Título fictício QA')
      eq(reads.filter(r=>r.type==='chapters').length,initialReads)
      eq(await shell.getByRole('heading',{name:'Edit information',exact:true}).count(),1)
      for(const [label,path] of [['View work','/works/'+widA],['Book cover','/cover-studio?work='+widA],['Versions','/works/'+widA+'/versions'],['Schedule','/works/'+widA+'/schedule'],['Export','/works/'+widA+'/export'],['Collaboration','/works/'+widA+'/contribute'],['Write','/write']]){
        const link=shell.locator('.manage-top-actions').getByRole('link',{name:label,exact:true})
        eq(await link.isVisible(),true);eq(await link.getAttribute('href'),path);eq((await link.boundingBox()).height>=44,true)
      }
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'manage-overview-'+theme+'-'+width+'.png'),fullPage:true})
      mutationError='FANDOM_REQUIRED';await shell.getByRole('button',{name:'Save changes',exact:true}).click();await shell.getByText('Add at least one fandom.',{exact:true}).waitFor();eq(await shell.getByLabel('Title',{exact:true}).inputValue(),'Título fictício QA');eq(writes.length,before+1);eq(writes.at(-1).actor,a);mutationError=null
      const tabs=shell.locator('.manage-sidebar nav button');await tabs.nth(1).click();eq(await tabs.nth(1).getAttribute('aria-pressed'),'true')
      const ch=shell.locator('.chapter-manager-card').first();eq(await ch.getByRole('button',{name:'Move chapter up'}).isDisabled(),true);eq((await ch.getByRole('button',{name:'Move chapter up'}).boundingBox()).height>=44,true)
      await shell.getByRole('button',{name:'+ New chapter',exact:true}).click();await shell.getByLabel('New chapter title',{exact:true}).fill('Synthetic QA chapter')
      eq(await shell.getByLabel('New chapter status',{exact:true}).isVisible(),true)
      eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'manage-chapters-'+theme+'-'+width+'.png'),fullPage:true})
      await shell.locator('.new-chapter-card').getByRole('button',{name:'Cancel',exact:true}).click()
      await tabs.nth(2).click();eq(await tabs.nth(2).getAttribute('aria-pressed'),'true')
      eq(await shell.getByRole('button',{name:'Delete work',exact:true}).isDisabled(),true)
      await shell.getByRole('button',{name:'Português (Brasil)',exact:true}).click()
      await shell.getByRole('heading',{name:'Excluir obra',exact:true}).waitFor()
      eq(await shell.getByRole('button',{name:'Excluir obra',exact:true}).isDisabled(),true)
      eq(writes.length,before+1);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
      await tabs.nth(0).click();eq(await shell.getByLabel('Título',{exact:true}).inputValue(),'Título fictício QA')
      await t.ctx.close()
    }
    console.log('Work management locale and mobile checks:',checks);return
  }
  if(process.env.NOVA_QA_CONFIRM_FOCUS==='1'){
    const baseline=process.env.NOVA_QA_EXPECT_LEGACY==='1'
    for(const [width,theme] of baseline?[[390,'dark']]:[[320,'light'],[390,'dark'],[1366,'light'],[1366,'dark']]){
      const t=await open(width,a,'/works/'+widA+'/manage',null,theme),p=t.p;await p.getByLabel('Título',{exact:true}).waitFor();await p.locator('.manage-sidebar nav button').nth(1).click()
      const trigger=p.locator('.chapter-manager-card').first().getByRole('button',{name:'Excluir capítulo',exact:true}),dialog=p.getByRole('dialog'),cancel=dialog.getByRole('button',{name:'Cancelar',exact:true}),confirm=dialog.getByRole('button',{name:'Excluir capítulo',exact:true})
      await trigger.focus();await trigger.press('Enter');await dialog.waitFor();await p.waitForTimeout(160)
      if(baseline){console.log({width,focusOnDelete:await confirm.evaluate(el=>el===document.activeElement)});await cancel.click();await t.ctx.close();continue}
      eq(await cancel.evaluate(el=>el===document.activeElement),true);const before=writes.length
      eq(await auditModal(p,dialog,'confirmation-'+theme),0)
      if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,`confirm-safe-${engine.name}-${width}-${theme}.png`)})
      await p.keyboard.press('Enter');await dialog.waitFor({state:'hidden'});eq(writes.length,before);eq(await p.locator('.chapter-manager-card').count(),1);await p.waitForFunction(el=>el===document.activeElement,await trigger.elementHandle())
      await trigger.press('Enter');await dialog.waitFor();eq(await cancel.evaluate(el=>el===document.activeElement),true);await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});eq(writes.length,before)
      // An explicit click still performs the requested action in the fictional stub.
      mutationError='QA_DECLINED';await trigger.focus();await trigger.press('Enter');await dialog.waitFor();await confirm.click();await p.locator('.manage-alert.error').waitFor();eq(writes.length,before+1);eq(writes.at(-1).p.endsWith('/delete_chapter'),true);eq(await p.locator('.chapter-manager-card').count(),1);mutationError=null
      await t.ctx.close()
    }
    console.log('Destructive-confirmation keyboard checks:',checks,'baseline',baseline);return
  }
  if(publicErrorMode){
    const baseline=process.env.NOVA_QA_EXPECT_LEGACY==='1'
    for(const theme of baseline?['light']:['light','dark'])for(const width of baseline?[390]:[320,1366]){
      const t=await open(width,a,'/works/'+widA+'/manage',null,theme),p=t.p,logs=[];p.on('console',m=>logs.push(m.text()))
      const title=p.getByLabel('Título',{exact:true});await title.waitFor();await title.fill('Título fictício editado QA');const save=p.getByRole('button',{name:'Salvar alterações',exact:true}),alert=p.locator('.manage-alert.error')
      mutationError=privateFixtureMarker;await save.click()
      if(baseline){await alert.waitFor();eq((await alert.innerText()).includes(privateFixtureMarker),true);eq(logs.some(x=>x.includes(privateFixtureMarker)),true);await t.ctx.close();continue}
      const noLeak=async expected=>{await p.waitForFunction(msg=>document.querySelector('.manage-alert.error')?.textContent===msg,expected);eq(await alert.innerText(),expected);eq(await p.getByText(privateFixtureMarker,{exact:false}).count(),0);eq(logs.some(x=>x.includes(privateFixtureMarker)),false)}
      await noLeak('Não foi possível salvar a obra. Revise os dados e tente novamente.');eq(logs.some(s=>s==='[Archive Nova] UI operation failed: work-update'),true);eq(await title.inputValue(),'Título fictício editado QA');eq(await save.isEnabled(),true)
      mutationError='FANDOM_REQUIRED';await save.click();await noLeak('Adicione pelo menos um fandom à obra.')
      mutationError=privateFixtureMarker;await p.locator('.manage-sidebar nav button').nth(1).click()
      const chapter=p.locator('.chapter-manager-card').first();await chapter.getByRole('button',{name:'Salvar capítulo',exact:true}).click();await noLeak('Não foi possível salvar o capítulo. Seu editor continua aberto.');eq(await chapter.locator('input').first().inputValue(),'Capítulo privado Alfa QA')
      await p.getByRole('button',{name:/Novo capítulo/}).click();const create=p.locator('.new-chapter-card');await create.locator('[contenteditable=true]').fill('Texto fictício do novo capítulo QA');await create.getByRole('button',{name:'Adicionar capítulo',exact:true}).click();await noLeak('Não foi possível adicionar o capítulo. Revise os dados e tente novamente.');eq(await create.locator('[contenteditable=true]').innerText(),'Texto fictício do novo capítulo QA');await create.getByRole('button',{name:'Cancelar',exact:true}).click()
      await chapter.getByRole('button',{name:'Excluir capítulo',exact:true}).click();await p.getByRole('dialog').getByRole('button',{name:'Excluir capítulo',exact:true}).click();await noLeak('Não foi possível excluir o capítulo. Tente novamente.');eq(await p.locator('.chapter-manager-card').count(),2)
      await chapter.getByRole('button',{name:'Mover capítulo para baixo',exact:true}).click();await noLeak('Não foi possível reordenar os capítulos. A lista será atualizada.');await p.getByText('Capítulo privado Alfa QA',{exact:true}).first().waitFor();eq((await p.locator('.chapter-manager-card').first().innerText()).includes('Capítulo privado Alfa QA'),true)
      await p.locator('.manage-sidebar nav button').nth(2).click();await p.locator('.danger-zone-card input').fill('Obra privada Alfa QA');await p.locator('.danger-zone-card').getByRole('button',{name:'Excluir obra',exact:true}).click();await p.getByRole('dialog').getByRole('button',{name:'Excluir obra',exact:true}).click();await noLeak('Não foi possível excluir a obra. Tente novamente.');eq(new URL(p.url()).pathname,'/works/'+widA+'/manage')
      await p.evaluate(require('axe-core').source);const audit=await p.evaluate(async()=>{const a=await window.axe.run(document.querySelector('.manage-page'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:a.incomplete.reduce((n,v)=>n+v.nodes.length,0)}});console.log(JSON.stringify({width,theme,audit}));eq(audit.violations.length,0);eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      if(process.env.NOVA_QA_SCREENSHOTS)await p.screenshot({path:require('node:path').join(process.env.NOVA_QA_SCREENSHOTS,'work-error-'+theme+'-'+width+'.png')})
      await t.ctx.close()
    }
    eq(writes.length,baseline?1:28);eq(writes.every(w=>w.actor===a),true);return
  }
  const creatorSupport=t=>t.p.locator('form').first()
  const projectSupport=t=>t.p.locator('.project-support-admin')
  if(process.env.NOVA_QA_LEGACY_SUPPORT==='1'){
    const t=await open(390,a,'/settings/support');await creatorSupport(t).getByLabel('Chave PIX').waitFor();await t.p.waitForFunction(()=>document.querySelector('form input[placeholder*="telefone"]')?.value==='alfa@example.invalid')
    await change(t,b);await sleep(650);eq(await creatorSupport(t).getByLabel('Chave PIX').inputValue(),'alfa@example.invalid');eq(await projectSupport(t).count(),1);await t.ctx.close();return
  }
  if(process.env.NOVA_QA_SUPPORT==='1'){
    for(const width of [320,390,1366]){
      const t=await open(width,a,'/settings/support');await t.p.waitForFunction(()=>document.querySelector('form input[placeholder*="telefone"]')?.value==='alfa@example.invalid');await projectSupport(t).waitFor()
      await creatorSupport(t).getByLabel('Mensagem para leitores').fill('Rascunho privado Alfa QA');await change(t,b)
      await t.p.waitForFunction(()=>document.querySelector('form input[placeholder*="telefone"]')?.value==='beta@example.invalid')
      eq(await creatorSupport(t).getByLabel('Mensagem para leitores').inputValue(),'Configuração Beta QA');eq(await projectSupport(t).count(),0)
      await change(t,null);await t.p.getByRole('heading',{name:'Entre para acessar suas opções de apoio.'}).waitFor();eq(await t.p.locator('form').count(),0);await t.ctx.close()
    }
    eq(writes.length,0)
    const o=await open(390,a,'/settings/support');await projectSupport(o).waitFor();admin=false;await o.p.evaluate(()=>window.dispatchEvent(new Event('focus')));await projectSupport(o).waitFor({state:'detached'});eq(await projectSupport(o).count(),0);await o.ctx.close();admin=true
    const q=await open(390,b,'/settings/support');await creatorSupport(q).getByLabel('Chave PIX').waitFor();await creatorSupport(q).getByLabel('Mensagem para leitores').fill('Configuração fictícia alterada');await creatorSupport(q).getByRole('button',{name:'Salvar meu apoio'}).click();await q.p.getByText('Configurações de apoio salvas.',{exact:true}).waitFor();eq(writes.length,1);eq(writes[0].actor,b);eq(writes[0].body.user_id,b);eq(writes[0].body.enabled,false);await q.ctx.close();return
  }
  const writer=(t,id)=>t.p.getByRole('heading',{name:'Rascunho privado '+who(id)+' QA',exact:true})
  const studio=(t,id)=>t.p.getByText('Rascunho privado '+who(id)+' QA',{exact:true}).first()
  const works=(t,id)=>t.p.getByRole('heading',{name:'Obra privada '+who(id)+' QA',exact:true})
  const manage=t=>t.p.getByLabel('Título',{exact:true})
  const beta=t=>t.p.getByText('Segredo beta Alfa QA',{exact:true})
  const analytics=(t,id)=>t.p.locator('.analytics-chart article').getByText('Métrica privada '+who(id)+' QA',{exact:true})
  const comments=(t,id)=>t.p.getByText('Comentário privado '+who(id)+' QA',{exact:true})
  const version=(t,id)=>t.p.getByRole('heading',{name:'Capítulo 1: Versão privada '+who(id)+' QA',exact:true})
  const schedule=(t,id)=>t.p.getByText('01 · Capítulo privado '+who(id)+' QA',{exact:true})
  const extras=[['/dashboard/analytics',analytics],['/dashboard/comments',comments],['/works/'+widA+'/versions',version],['/works/'+widA+'/schedule',schedule]]
  if(process.env.NOVA_QA_LEGACY_EXTRAS==='1'){
    for(const [path,marker] of extras){const t=await open(390,a,path);await marker(t,a).waitFor();await change(t,b);await sleep(650);eq(await marker(t,a).count(),1);await t.ctx.close()}return
  }
  if(process.env.NOVA_QA_EXTRAS==='1'){
    for(const width of [320,390,1366]){
      for(const [path,marker] of extras){
       const t=await open(width,a,path);await marker(t,a).waitFor()
       if(path.endsWith('comments')){await t.p.getByRole('button',{name:'Responder',exact:true}).first().click();await t.p.getByLabel('Sua resposta').fill('Rascunho privado QA')}
       if(path.endsWith('versions')){await t.p.getByRole('button',{name:'Restaurar',exact:true}).click();await t.p.getByRole('dialog').waitFor()}
       if(path.endsWith('schedule'))await t.p.locator('input[type=datetime-local]').fill('2027-01-10T12:30')
       await change(t,b)
       if(path.startsWith('/works')){await t.p.getByRole('heading',{name:/Somente o autor|Obra não encontrada/}).waitFor();eq(await t.p.getByRole('dialog').count(),0);eq(await t.p.locator('input[type=datetime-local]').count(),0)}else await marker(t,b).waitFor()
       eq(await marker(t,a).count(),0)
       if(path.endsWith('comments'))eq(await t.p.getByLabel('Sua resposta').count(),0)
       await change(t,null);await t.p.getByRole('heading',{name:/Entre para acessar/}).waitFor();eq(await marker(t,b).count(),0);await t.ctx.close()
      }
    }
    eq(writes.length,0)
    delay=true;const offset=reads.length,t=await open(390,a,'/dashboard/analytics');for(let i=0;i<60&&!reads.slice(offset).some(x=>x.actor===a&&x.type==='analytics');i++)await sleep(25);await change(t,b);await analytics(t,b).waitFor();await sleep(1500);eq(await analytics(t,a).count(),0);await t.ctx.close();delay=false
    const c=await open(390,a,'/dashboard/comments');await comments(c,a).waitFor();await c.p.getByRole('button',{name:'Responder',exact:true}).first().click();await c.p.getByLabel('Sua resposta').fill('Resposta QA Alfa');writeDelay=true
    await c.p.getByRole('button',{name:'Responder',exact:true}).first().click();for(let i=0;i<60&&!writes.length;i++)await sleep(25);eq(writes.length,1);eq(writes[0].actor,a);await change(c,b);await comments(c,b).waitFor();await c.p.getByRole('button',{name:'Responder',exact:true}).first().click();await c.p.getByLabel('Sua resposta').fill('Resposta QA Beta');await sleep(1450);eq(await c.p.getByLabel('Sua resposta').inputValue(),'Resposta QA Beta');await c.ctx.close();writeDelay=false
    const v=await open(390,a,'/works/'+widA+'/versions');await version(v,a).waitFor();await v.p.getByRole('button',{name:'Restaurar',exact:true}).click();await v.p.getByRole('button',{name:'Restaurar versão',exact:true}).click();await v.p.getByText('Versão restaurada.',{exact:true}).waitFor();eq(writes.at(-1).actor,a);eq(writes.at(-1).body.target_version,did);await v.ctx.close()
    const q=await open(390,a,'/works/'+widA+'/schedule');await schedule(q,a).waitFor();const input=q.p.locator('input[type=datetime-local]');await input.fill('2027-01-10T12:30');const expected=await input.evaluate(x=>new Date(x.value).toISOString());await q.p.getByRole('button',{name:'Agendar',exact:true}).click();await q.p.getByText('Publicação agendada.',{exact:true}).waitFor();eq(writes.at(-1).actor,a);eq(writes.at(-1).body.target_chapter,cid);eq(writes.at(-1).body.publish_at,expected);await q.ctx.close();return
  }
  const paths=[['/write',writer],['/dashboard/works',works],['/dashboard',studio],['/works/'+widA+'/manage',manage],['/beta/'+invite,beta]]
  async function ready(t,path,marker,id=a){if(path==='/dashboard'){await t.p.getByRole('button',{name:/Rascunhos/}).first().click()}await marker(t,id).waitFor()}
  if(process.env.NOVA_QA_AUTH_VISUAL==='1'){
    const fs=require('node:fs'),path=require('node:path'),axe=require('axe-core'),out=process.env.NOVA_QA_SCREENSHOTS
    if(!out)throw Error('Set local screenshot directory')
    fs.mkdirSync(out,{recursive:true});const results=[]
    const all=[...paths,...extras,['/settings/support',t=>creatorSupport(t).getByLabel('Chave PIX')]].map(x=>x)
    // All routes use account A and fictional records; no mutation is permitted.
    for(const theme of ['light','dark'])for(const width of [320,390,1366])for(const [route,marker] of all){
      const t=await open(width,a,route,null,theme),page=t.p
      if(route==='/settings/support'){await creatorSupport(t).getByLabel('Chave PIX').waitFor();await projectSupport(t).waitFor()}
      else await ready(t,route,marker)
      const inspect=async(state)=>{
        await page.evaluate(axe.source)
        const result=await page.evaluate(async()=>({layout:{width:innerWidth,scroll:document.documentElement.scrollWidth,theme:document.documentElement.dataset.theme,text:document.body.innerText.trim().length},audit:await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})}))
        const file=theme+'-'+width+'-'+route.slice(1).replaceAll('/','--')+'-'+state+'.png'
        await page.screenshot({path:path.join(out,file),animations:'disabled'})
        results.push({route,state,theme,width,file,layout:result.layout,violations:result.audit.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:result.audit.incomplete.reduce((n,v)=>n+v.nodes.length,0)})
      }
      await inspect('opened')
      if(route.endsWith('/comments')){await page.getByRole('button',{name:'Responder',exact:true}).first().click();await page.getByLabel('Sua resposta').fill('Exemplo fictício de resposta');await inspect('reply-draft')}
      if(route.endsWith('/versions')){await page.getByRole('button',{name:'Restaurar',exact:true}).click();await page.getByRole('dialog').waitFor();await inspect('confirmation')}
      await t.ctx.close()
    }
    eq(writes.length,0);fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({scope:'local fictional author/admin, no mutations',results},null,2));console.log(JSON.stringify({views:results.length,violationViews:results.filter(r=>r.violations.length).length,overflow:results.filter(r=>r.layout.scroll>r.width+1).length,rules:[...new Set(results.flatMap(r=>r.violations.map(v=>v.id)))]}));return
  }
  if(process.env.NOVA_QA_LEGACY==='1'){
    for(const [path,marker] of paths){const t=await open(390,a,path);await ready(t,path,marker);await change(t,b);await sleep(650);eq(await marker(t,a).count(),1);await t.ctx.close()}return
  }
  for(const width of [320,390,1366]){
   for(const [path,marker] of paths){
    const t=await open(width,a,path);await ready(t,path,marker)
    if(path==='/dashboard'){await t.p.getByRole('button',{name:'Excluir',exact:true}).first().click();await t.p.getByRole('dialog').waitFor()}
    if(path.startsWith('/beta'))await t.p.getByLabel('Seu comentário').fill('Feedback privado Alfa QA')
    await change(t,b)
    if(path==='/write'||path==='/dashboard/works'){await marker(t,b).waitFor();eq(await marker(t,a).count(),0)}
    else if(path==='/dashboard'){await t.p.getByRole('heading',{name:'Olá, Autor Beta.'}).waitFor();eq(await t.p.getByRole('dialog').count(),0);eq(await marker(t,a).count(),0);await t.p.getByRole('button',{name:/Rascunhos/}).first().click();await marker(t,b).waitFor()}
    else if(path.startsWith('/works')){await t.p.getByRole('heading',{name:/Obra não encontrada|Somente o autor/}).waitFor();eq(await marker(t,a).count(),0)}
    else{await t.p.getByRole('button',{name:'Aceitar convite'}).waitFor();eq(await marker(t,a).count(),0);eq(await t.p.getByLabel('Seu comentário').count(),0)}
    await change(t,null)
    if(path==='/write')await t.p.waitForFunction(()=>!document.querySelector('.writer-home-v49'))
    else if(path==='/dashboard/works')await t.p.getByRole('heading',{name:'Entre para gerenciar o que você publicou.'}).waitFor()
    else if(path==='/dashboard')await t.p.getByRole('heading',{name:/Seu espaço para escrever/}).waitFor()
    else if(path.startsWith('/works'))await t.p.getByRole('heading',{name:'Entre para editar sua obra.'}).waitFor()
    else await t.p.getByRole('heading',{name:'Entre para abrir este convite.'}).waitFor()
    eq(await marker(t,a).count(),0);await t.ctx.close()
   }
  }
  eq(writes.length,0)
  delay=true;const start=reads.length,t=await open(390,a,'/write');for(let i=0;i<60&&!reads.slice(start).some(x=>x.actor===a&&x.type==='drafts');i++)await sleep(25);eq(reads.slice(start).some(x=>x.actor===a&&x.type==='drafts'),true);await change(t,b);await writer(t,b).waitFor();await sleep(1500);eq(await writer(t,a).count(),0);await t.ctx.close();delay=false
  const local={version:1,title:'Cópia do navegador QA',chapterTitle:'Exemplo privado QA',content:'<p>Texto sem conta QA</p>',updatedAt:new Date(0).toISOString()}
  const key='archive-nova:writer:draft:v1'
  const g=await open(390,a,'/write',{key,value:local});await writer(g,a).waitFor()
  await g.p.getByRole('button',{name:'+ Novo rascunho',exact:true}).click();await g.p.waitForURL('**/write/'+did);eq(writes.at(-1).body.initial_content_html,'<p></p>');eq(await g.p.evaluate(k=>JSON.parse(localStorage.getItem(k)).content,key),local.content);await g.ctx.close()
  const h=await open(390,a,'/write',{key,value:local});await writer(h,a).waitFor();await h.p.getByRole('button',{name:'Importar cópia local'}).click();await h.p.getByRole('dialog').waitFor();await h.p.getByRole('button',{name:'Importar para minha conta'}).click();await h.p.waitForURL('**/write/'+did);eq(writes.at(-1).body.initial_content_html,local.content);eq(await h.p.evaluate(k=>localStorage.getItem(k),key),null);await h.ctx.close()
 }finally{await browser?.close();await fixture?.close();app?.kill();stub.close();console.log('Author private surface assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
