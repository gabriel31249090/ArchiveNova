import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
const root=fileURLToPath(new URL('../../',import.meta.url))
const require=createRequire(new URL('../../package.json',import.meta.url))
const JSZip=require('jszip')
const {PDFDocument}=require('pdf-lib')
const dbPort=Number(process.env.NOVA_QA_DB_PORT||3119),origin='http://127.0.0.1:3106', dbOrigin='http://127.0.0.1:'+dbPort
const user={id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'user@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const jwtPart=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
const header=jwtPart({alg:'HS256',typ:'JWT'}),payload=jwtPart({sub:user.id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:dbOrigin+'/auth/v1'})
const token=header+'.'+payload+'.'+createHmac('sha256','local-synthetic-only').update(header+'.'+payload).digest('base64url')
const cookie='sb-127-auth-token=base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'synthetic-token',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let rateLimited=false,checks=0,rateCalls=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const yes=x=>{assert.ok(x);checks++}
const mock=createServer((req,res)=>{
 res.setHeader('Content-Type','application/json')
 if(req.url.startsWith('/auth/v1/user')&&req.headers.authorization==='Bearer '+token){res.end(JSON.stringify(user));return}
 if(req.url.includes('/rpc/writer_consume_import_rate_limit')){
  rateCalls++
  if(rateLimited){res.writeHead(400);res.end(JSON.stringify({message:'RATE_LIMITED',code:'P0001'}));return}
  res.end('null');return
 }
 res.writeHead(401);res.end(JSON.stringify({message:'no auth fixture'}))
})
await new Promise(ok=>mock.listen(dbPort,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3106'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:dbOrigin,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit'})
function form(name,data,type='application/octet-stream'){const f=new FormData();f.set('file',new Blob([data],{type}),name);return f}
async function post(body,headers={}){const response=await fetch(origin+'/api/import-document',{method:'POST',body,headers:{origin,cookie,...headers},...(body instanceof ReadableStream?{duplex:'half'}:{})});return {status:response.status,data:await response.json(),headers:response.headers}}
async function makeDocx(extra={}){const z=new JSZip();for(const [name,data] of Object.entries({
 '[Content_Types].xml':'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
 '_rels/.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
 'word/document.xml':'<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>DOCX QA</w:t></w:r></w:p></w:body></w:document>',...extra
}))z.file(name,data);return z.generateAsync({type:'nodebuffer',compression:'DEFLATE'})}
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin+'/offline')).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 const customStyle=async()=>{
  const {Document,Paragraph,Packer}=require('docx')
  const custom=await Packer.toBuffer(new Document({styles:{paragraphStyles:[{id:'QAFictional',name:'QA_FICTIONAL_STYLE_DETAIL',basedOn:'Normal',next:'Normal',quickFormat:true}]},sections:[{children:[new Paragraph({style:'QAFictional',text:'Texto fictício com estilo personalizado.'})]}]}))
  const r=await post(form('style.docx',custom));eq(r.status,200);yes(r.data.html.includes('Texto fictício com estilo personalizado.'))
  if(process.env.NOVA_QA_EXPECT_LEGACY_WARNING==='1')yes(r.data.warnings.some(w=>w.includes('QA_FICTIONAL_STYLE_DETAIL')))
  else {yes(r.data.warnings.includes('Parte da formatação do DOCX pode ter sido simplificada. Revise a prévia antes de importar.'));yes(!r.data.warnings.some(w=>w.includes('QA_FICTIONAL_STYLE_DETAIL')))}
 }
 if(process.env.NOVA_QA_EXPECT_LEGACY_WARNING==='1'){await customStyle();console.log('DOCX converter warning baseline assertions:',checks);process.exitCode=0}
 else {
 eq((await post(form('a.txt','abc'),{origin:'https://other.invalid'})).status,403)
 eq((await post('not-multipart',{'content-type':'text/plain'})).status,415)
 eq((await post(form('a.txt','abc'),{cookie:''})).status,401)
 eq(rateCalls,0)
 await customStyle()
 const valid=await post(form('a.txt','Texto QA'))
 eq(valid.status,200);yes(valid.data.html.includes('Texto QA'));yes(valid.headers.get('cache-control').includes('no-store'))
 const literal=await post(form('literal.txt','<img src=x onerror=qa> & "literal"'))
 eq(literal.status,200);yes(literal.data.html.includes('&lt;img'));yes(!literal.data.html.includes('<img'));
 const md=await post(form('literal.md','# Title QA\n\n**Bold QA**\n\n<img src=x onerror=qa>\n\n[link](https://example.invalid)'))
 eq(md.status,200);yes(md.data.html.includes('<h1>Title QA</h1>'));yes(md.data.html.includes('<strong>Bold QA</strong>'));yes(md.data.html.includes('&lt;img'));yes(!md.data.html.includes('<img'));
 const html=await post(form('a.html','<script>bad</script><p>safe QA</p><img src="x" onerror="bad()">'))
 eq(html.status,200);yes(html.data.html.includes('safe QA'));yes(!html.data.html.includes('<script'));yes(!html.data.html.includes('onerror'))
 eq((await post(form('wrong.docx','not docx'))).status,415)
 eq((await post(form('wrong.pdf','not pdf'))).status,415)
 eq((await post(form('empty.txt',''))).status,400)
 const exactFile=await post(form('boundary.txt','A'.repeat(4*1024*1024)))
 eq(exactFile.status,200);eq(exactFile.data.characters,4*1024*1024);eq(exactFile.data.words,1)
 eq((await post(form('over.txt','A'.repeat(4*1024*1024+1)))).status,413)
 const twice=form('a.txt','a');twice.append('file',new Blob(['b']),'b.txt')
 eq((await post(twice)).status,400)
 const oversized=new ReadableStream({start(c){c.enqueue(new Uint8Array(4_400_001));c.close()}})
 eq((await post(oversized,{'content-type':'multipart/form-data; boundary=qa'})).status,413)
 const document=await makeDocx();const doc=await post(form('doc.docx',document))
 eq(doc.status,200);yes(doc.data.html.includes('DOCX QA'))
 if(process.env.NEXT_PUBLIC_NOVA_WRITER_IMAGES!=='true'){
  const {Document,Paragraph,ImageRun,Packer}=require('docx')
  const sharp=require('sharp'),source=Buffer.from(readFileSync(new URL('./fixtures/writer-qa-image.b64',import.meta.url),'utf8'),'base64')
  const png=await sharp(source).png().toBuffer()
  const imageDoc=await Packer.toBuffer(new Document({sections:[{children:[new Paragraph('Text retained'),new Paragraph({children:[new ImageRun({type:'png',data:png,transformation:{width:120,height:80}})]})]}]}))
  const disabled=await post(form('image-off.docx',imageDoc));eq(disabled.status,200);eq(!!disabled.data.images,false);yes(disabled.data.html.includes('Text retained'));yes(!disabled.data.html.includes('NOVAIMG'));yes(!disabled.data.html.includes('data:image'))
 }
 const large=await makeDocx({'word/large.xml':'x'.repeat(9*1024*1024)})
 eq((await post(form('large.docx',large))).status,413)
 const pdf=await PDFDocument.create();pdf.addPage().drawText('PDF QA');const pdfResult=await post(form('one.pdf',await pdf.save()))
 eq(pdfResult.status,200);yes(pdfResult.data.html.includes('PDF QA'))
 rateLimited=true;const limited=await post(form('a.txt','abc'));eq(limited.status,429);eq(limited.headers.get('retry-after'),'600')
 console.log('Import API assertions:',checks)
 }
}finally{app.kill();mock.close()}
