import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {readFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {Document,Paragraph,TextRun,ImageRun,Packer,HeadingLevel} from 'docx'
import JSZip from 'jszip'
import sharp from 'sharp'
import {chromium} from 'playwright'
import {prepareDocxImages} from '../../lib/writer-image-import.ts'
import {verifyDocxArchive} from '../../lib/docx-guard.ts'
import {isWebpImage} from '../../lib/writer-image.ts'
const root=fileURLToPath(new URL('../../',import.meta.url)),origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',did='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',cid='cccccccc-cccc-4ccc-accc-cccccccccccc'
const user={id:owner,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const img=Buffer.from(readFileSync(new URL('./fixtures/writer-qa-image.b64',import.meta.url),'utf8'),'base64'),png=await sharp(img).png().toBuffer()
const drawing=()=>new ImageRun({type:'png',data:png,transformation:{width:280,height:160},altText:{title:'Montanhas',description:'Ilustração fictícia',name:'QA'}})
const makeDoc=async count=>Packer.toBuffer(new Document({sections:[{children:[new Paragraph({heading:HeadingLevel.HEADING_1,text:'CAPÍTULO ILUSTRADO'}),new Paragraph({children:[new TextRun('ANTES QA '),...Array.from({length:count},drawing),new TextRun(' DEPOIS QA')]}),new Paragraph('Texto adicional.')] }]}))
const source=await makeDoc(1)
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++}
await verifyDocxArchive(source)
const prepared=await prepareDocxImages(source)
eq(prepared.images.length,1);eq(prepared.skipped,0);eq(isWebpImage(Buffer.from(prepared.images[0].base64,'base64')),true)
eq(prepared.images[0].alt,'Ilustração fictícia')
const raw=await (await JSZip.loadAsync(prepared.buffer)).file('word/document.xml').async('string');eq(raw.indexOf('ANTES QA')<raw.indexOf(prepared.images[0].token)&&raw.indexOf(prepared.images[0].token)<raw.indexOf('DEPOIS QA'),true)
const larger=await makeDoc(12);await verifyDocxArchive(larger);const limited=await prepareDocxImages(larger);eq(limited.images.length,10);eq(limited.skipped,2)
const external=await JSZip.loadAsync(source)
const relationships=external.file('word/_rels/document.xml.rels'),rel=await relationships.async('string')
external.file('word/_rels/document.xml.rels',rel.replace(/Target="media\/[^"]+"/,'Target="file:///tmp/synthetic-only.png" TargetMode="External"'))
const externalBuffer=await external.generateAsync({type:'nodebuffer'})
eq((await prepareDocxImages(externalBuffer)).images.length,0)
const corrupt=await JSZip.loadAsync(source);for(const path of Object.keys(corrupt.files).filter(p=>p.startsWith('word/media/')&&!corrupt.files[p].dir))corrupt.file(path,'Not a raster')
eq((await prepareDocxImages(await corrupt.generateAsync({type:'nodebuffer'}))).images.length,0)
const initial='<p>RAScunho existente QA</p>';let html=initial,revision=1,uploads=[],mode='allow',saveCalls=0
const chapter=()=>({id:cid,title:'Capítulo de teste',content_html:html,content_json:{},word_count:3,position:1,revision,status:'DRAFT',updated_at:new Date().toISOString()})
const draft=()=>({id:did,title:'Obra QA',revision,created_at:new Date(0).toISOString(),updated_at:new Date().toISOString(),chapters:[chapter()]})
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS,HEAD');res.setHeader('Content-Type','application/json')
 if(req.method==='OPTIONS'){res.end();return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p.endsWith('/writer_consume_import_rate_limit')){res.end('null');return}
 if(p.endsWith('/get_writer_draft')){res.end(JSON.stringify(draft()));return}
 if(p.endsWith('/writer_workspace_state')){res.end(JSON.stringify({assets:[],annotations:[],versions:[],activity:[],beta_invites:[],beta_feedback:[]}));return}
 if(p.endsWith('/save_writer_draft')){let raw='';for await(const c of req)raw+=c;const data=JSON.parse(raw);html=data.next_content_html;revision++;saveCalls++;res.end(JSON.stringify({ok:true,conflict:false,draft_revision:revision,chapter_revision:revision,updated_at:new Date().toISOString()}));return}
 if(p.endsWith('/writer_import_chapters')){let raw='';for await(const c of req)raw+=c;const data=JSON.parse(raw);html=data.imported_chapters.map(c=>c.html).join('');res.end(JSON.stringify(data.imported_chapters.length));return}
 if(p.includes('/storage/v1/object/')&&p.includes('/writer-media-private/')){
  if(req.method==='POST'){let size=0;for await(const c of req)size+=c.length;uploads.push({path:p,size});if(mode==='deny'){res.statusCode=400;res.end(JSON.stringify({message:'WRITER_MEDIA_QUOTA'}));return}res.end(JSON.stringify({Key:p.split('/object/')[1]}));return}
  res.setHeader('Content-Type','image/webp');res.end(img);return
 }
 res.end('[]')
})
await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
let browser
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 const post=async buffer=>{const form=new FormData();form.set('file',new Blob([buffer]),'teste.docx');return fetch(origin+'/api/import-document',{method:'POST',body:form,headers:{origin,cookie:'sb-127-auth-token='+cookie}})}
 let response=await post(source);eq(response.status,200);eq(response.headers.get('cache-control')?.includes('no-store'),true);let json=await response.json()
 eq(json.images.length,1);eq(json.preview.includes(json.images[0].token),false);eq(json.html.includes(json.images[0].token),true)
 eq(json.html.includes('data:image'),false);eq(uploads.length,0)
 response=await post(externalBuffer);eq(response.status,200);json=await response.json();eq(!!json.images,false);eq(json.html.includes('ANTES QA'),true)
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
 for(const width of [320,390,1366]){
  html=initial;revision=1;uploads=[];saveCalls=0;mode='allow'
  const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'})
  await ctx.addCookies([{name:'sb-127-auth-token',value:cookie,url:origin,sameSite:'Lax'}])
  await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort())
  const p=await ctx.newPage();await p.goto(origin+'/write/'+did);await p.getByRole('textbox',{name:'Texto do capítulo'}).waitFor()
  const input=p.locator('input.writer-hidden-input')
  await input.setInputFiles({name:'ilustrado.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:source})
  const dialog=p.getByRole('dialog',{name:'ilustrado.docx'});await dialog.waitFor()
  eq(uploads.length,0);eq(await dialog.getByText('1 imagem(ns) pronta(s) para importar').isVisible(),true)
  eq(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
  eq(await dialog.getByRole('button',{name:'Cancelar'}).evaluate(el=>{const rgb=getComputedStyle(el).color.match(/\d+/g).map(Number);return rgb.slice(0,3).every(n=>n>190)}),true)
  await dialog.getByRole('button',{name:'Cancelar'}).click();eq(uploads.length,0);eq(await p.locator('.tiptap').innerText(), 'RAScunho existente QA')
  await input.setInputFiles({name:'ilustrado.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:source});await dialog.waitFor()
  if(process.env.NOVA_QA_SCREENSHOTS){mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-docx-preview-'+width+'.png'})}
  await dialog.getByRole('button',{name:'Importar para o editor →'}).click()
  const figure=p.locator('.tiptap figure.an-writer-image');await figure.waitFor()
  eq(uploads.length,1);eq(uploads[0].path.includes(owner),true);eq(await figure.locator('img').getAttribute('alt'),'Ilustração fictícia')
  const order=await p.locator('.tiptap').evaluate(el=>Array.from(el.children).map(n=>n.querySelector('figure')?'FIGURE':n.textContent).join('|'))
  eq(order.indexOf('ANTES QA')<order.indexOf('FIGURE')&&order.indexOf('FIGURE')<order.indexOf('DEPOIS QA'),true)
  await p.waitForTimeout(1800);eq(saveCalls>0,true);eq(html.includes('NOVAIMG'),false);eq(html.includes('data:image'),false);eq(html.includes('/api/writer-media/'+owner),true)
  eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
  if(process.env.NOVA_QA_SCREENSHOTS){await figure.evaluate(el=>el.scrollIntoView({block:'center'}));await figure.locator('img').evaluate(img=>img.decode());await p.waitForTimeout(250);await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/writer-docx-editor-'+width+'.png'})}
  if(width===390){
   mode='deny';uploads=[];await input.setInputFiles({name:'ilustrado.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:source});await dialog.waitFor()
   await dialog.getByRole('button',{name:'Importar para o editor →'}).click()
   await p.locator('.tiptap').getByText('[Imagem não importada: Ilustração fictícia]',{exact:false}).waitFor()
   eq(uploads.length,1);eq(await p.locator('.tiptap figure').count(),0);eq((await p.locator('.tiptap').innerText()).includes('DEPOIS QA'),true)
  }
  if(width===1366){
   const workspace=p.getByRole('button',{name:'Workspace',exact:true});await workspace.click()
   const dock=p.locator('#writer-workspace-dock');await dock.getByRole('button',{name:'Ferramentas',exact:true}).click()
   mode='allow';uploads=[];await dock.locator('input[type=file]').setInputFiles({name:'ilustrado.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:source})
   await dock.getByText(/1 capítulo\(s\) importado\(s\)/).waitFor()
   eq(uploads.length,1);eq(html.includes('/api/writer-media/'),true);eq(html.includes('NOVAIMG'),false);eq(html.indexOf('ANTES QA')<html.indexOf('<figure')&&html.indexOf('<figure')<html.indexOf('DEPOIS QA'),true)
  }
  await ctx.close()
 }
 console.log('Writer DOCX image import assertions:',checks)
}finally{await browser?.close();app.kill();stub.close()}
