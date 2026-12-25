import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import JSZip from 'jszip'
import {PDFDocument,PDFName,PDFDict} from 'pdf-lib'
import {manuscriptBlocks,loadExportImages} from '../../lib/writer-image-export.ts'
const root=fileURLToPath(new URL('../../',import.meta.url)),origin='http://127.0.0.1:3100',db='http://127.0.0.1:3119'
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',foreign='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',asset='cccccccc-cccc-4ccc-accc-cccccccccccc',wid='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id:owner,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='sb-127-auth-token=base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const image=Buffer.from(readFileSync(new URL('./fixtures/writer-qa-image.b64',import.meta.url),'utf8'),'base64')
const own='/api/writer-media/'+owner+'/'+asset+'.webp',other='/api/writer-media/'+foreign+'/'+asset+'.webp'
const figure=(src,alt='Ilustração das montanhas')=>'<figure data-writer-image="true" data-layout="wrap-left" data-width="45"><img src="'+src+'" alt="'+alt+'"/><figcaption>Legenda de teste</figcaption></figure>'
const html='<p>ANTES DA IMAGEM</p>'+figure(own)+'<p>DEPOIS DA IMAGEM</p>'+figure(other,'Imagem estrangeira')+figure('https://example.invalid/evil.png')+'<script>BLOCKED_SCRIPT</script>'
let mode='allow',calls=[],checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const blocks=manuscriptBlocks(html)
eq(blocks.filter(x=>x.kind==='image').length,2);eq(blocks[0].text,'ANTES DA IMAGEM');eq(blocks[1].src,own)
eq(blocks[1].width,45);eq(blocks[1].layout,'wrap-left');eq(blocks[2].text,'DEPOIS DA IMAGEM')
eq(JSON.stringify(blocks).includes('BLOCKED_SCRIPT'),false);eq(JSON.stringify(blocks).includes('example.invalid'),false)
const many=Array.from({length:24},(_,i)=>({...blocks[1],src:'/api/writer-media/'+owner+'/'+String(i).padStart(8,'0')+'-0000-4000-8000-000000000001.webp'}))
let readCount=0
const limited=await loadExportImages(many,owner,async()=>{readCount++;return new Blob([image])})
eq(readCount,20);eq(limited.size,20)
const bad=await loadExportImages([blocks[1]],owner,async()=>new Blob(['<svg>bad</svg>']))
eq(bad.size,0)
const stub=createServer(async(req,res)=>{
 const u=new URL(req.url,db),p=u.pathname
 res.setHeader('content-type','application/json')
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p==='/rest/v1/works'){res.end(JSON.stringify([{id:wid,title:'Obra ilustrada QA',summary:'Exemplo sintético',language:'pt-BR',creator_id:u.searchParams.get('id')==='eq.'+wid?owner:foreign}]));return}
 if(p==='/rest/v1/chapters'){res.end(JSON.stringify([{chapter_number:1,title:'Capítulo de teste',content:html,notes_before:'',notes_after:''}]));return}
 if(p.includes('/storage/v1/object/')&&p.includes('/writer-media-private/')){
  calls.push(p);if(mode==='deny'){res.statusCode=403;res.end('{}');return}res.setHeader('content-type','image/webp');res.end(mode==='invalid'?Buffer.from('not an image'):image);return
 }
 res.statusCode=404;res.end('{}')
})
await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 const route=(format,id=wid)=>origin+'/api/works/'+id+'/export?format='+format
 let r=await fetch(route('pdf'));eq(r.status,401);eq(calls.length,0)
 r=await fetch(route('pdf',foreign),{headers:{cookie}});eq(r.status,403);eq(calls.length,0)
 for(const format of ['txt','docx','pdf','epub']){
  calls=[];const response=await fetch(route(format),{headers:{cookie}});eq(response.status,200);eq(response.headers.get('cache-control')?.includes('no-store'),true)
  const bytes=new Uint8Array(await response.arrayBuffer());eq(calls.length,format==='txt'?0:1);eq(calls.every(x=>x.includes(owner)),true)
  if(process.env.NOVA_QA_EXPORTS){mkdirSync(process.env.NOVA_QA_EXPORTS,{recursive:true});writeFileSync(process.env.NOVA_QA_EXPORTS+'/writer-illustrated.'+format,bytes)}
  if(format==='txt'){const s=Buffer.from(bytes).toString();eq(s.includes('[Imagem: Ilustração das montanhas]'),true);eq(s.includes('Legenda de teste'),true);eq(s.includes('BLOCKED_SCRIPT'),false)}
  if(format==='docx'){
   const zip=await JSZip.loadAsync(bytes),xml=await zip.file('word/document.xml').async('string')
   eq(Object.keys(zip.files).filter(k=>k.startsWith('word/media/')&&k.endsWith('.png')).length,1)
   eq(xml.indexOf('ANTES DA IMAGEM')<xml.indexOf('<w:drawing>')&&xml.indexOf('<w:drawing>')<xml.indexOf('DEPOIS DA IMAGEM'),true)
   eq(xml.includes('Ilustração das montanhas'),true);eq(xml.includes('Imagem estrangeira'),true)
  }
  if(format==='pdf'){
   const pdf=await PDFDocument.load(bytes);const images=pdf.context.enumerateIndirectObjects().filter(([,o])=>o.dict instanceof PDFDict&&o.dict.get(PDFName.of('Subtype'))?.toString()==='/Image')
   eq(images.length,1);eq(pdf.getPageCount()>0,true)
  }
  if(format==='epub'){
   const zip=await JSZip.loadAsync(bytes),chapter=await zip.file('OEBPS/chapter-1.xhtml').async('string'),manifest=await zip.file('OEBPS/content.opf').async('string')
   eq(Object.keys(zip.files).filter(k=>k.startsWith('OEBPS/images/')&&k.endsWith('.png')).length,1)
   eq(chapter.indexOf('ANTES DA IMAGEM')<chapter.indexOf('<img')&&chapter.indexOf('<img')<chapter.indexOf('DEPOIS DA IMAGEM'),true)
   eq(chapter.includes('alt="Ilustração das montanhas"'),true);eq(manifest.includes('image/png'),true);eq(chapter.includes('example.invalid'),false)
  }
 }
 for(const kind of ['deny','invalid']){
  mode=kind;calls=[];const response=await fetch(route('epub'),{headers:{cookie}});eq(response.status,200);eq(calls.length,1)
  const zip=await JSZip.loadAsync(await response.arrayBuffer()),chapter=await zip.file('OEBPS/chapter-1.xhtml').async('string')
  eq(chapter.includes('[Imagem: Ilustração das montanhas]'),true);eq(Object.keys(zip.files).some(k=>k.endsWith('.png')),false)
 }
 console.log('Writer illustrated export assertions:',checks)
}finally{app.kill();stub.close()}
