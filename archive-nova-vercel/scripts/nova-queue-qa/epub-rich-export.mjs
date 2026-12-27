/** Local synthetic EPUB formatting check through actual export route; no external data or requests. */
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import JSZip from 'jszip'
import {DOMParser} from '@xmldom/xmldom'
import {renderEpubManuscript,epubXmlEscape} from '../../lib/writer-epub-export.ts'
const root=fileURLToPath(new URL('../../',import.meta.url)),origin='http://127.0.0.1:3100',db='http://127.0.0.1:3119'
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',foreign='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',asset='cccccccc-cccc-4ccc-accc-cccccccccccc',wid='dddddddd-dddd-4ddd-addd-dddddddddddd'
const user={id:owner,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='sb-127-auth-token=base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const image=Buffer.from(readFileSync(new URL('./fixtures/writer-qa-image.b64',import.meta.url),'utf8'),'base64')
const figure=(id,alt)=>'<figure data-writer-image="true" data-layout="wrap-left" data-width="45"><img src="/api/writer-media/'+id+'/'+asset+'.webp" alt="'+alt+'"/><figcaption>Legenda de teste</figcaption></figure>'
const rich='<h1>O bosque de papel</h1><p style="text-align:center;font-size:24px">A primeira página: <strong>negrito</strong>, <em>itálico</em> e <strong><em>ambos</em></strong>.</p><p>Uma <u>palavra sublinhada</u>, <s>rasurada</s>, <mark>destacada</mark>. H<sub>2</sub>O e x<sup>2</sup>.<br>Nova linha, café &amp; estrelas ★.</p><h2>Inventário</h2><ul><li><p>Uma pena</p><ul><li>Um tinteiro</li></ul></li><li>Uma lanterna</li></ul><ol><li>Primeiro passo</li><li>Segundo passo</li></ol><blockquote><p>Uma citação do viajante.</p></blockquote><pre><code>Linha um\n  Linha dois</code></pre><table><thead><tr><th>Item</th><th>Valor</th></tr></thead><tbody><tr><td colspan="2">Dois cadernos</td></tr></tbody></table><p>ANTES DA IMAGEM</p>'+figure(owner,'Ilustração das montanhas')+'<p>DEPOIS DA IMAGEM</p>'+figure(foreign,'Ilustração indisponível')+'<p><a href="https://example.invalid/referencia">Referência em texto</a> e <span style="color:#123456">cor personalizada</span>.</p><hr><div data-page-break="true"></div><h3>Depois da quebra</h3><p>Fim com símbolo ✨.</p>'
let checks=0,calls=[],mode='allow'
const eq=(a,b,msg)=>{assert.deepEqual(a,b,msg);checks++}
const yes=(a,msg)=>eq(Boolean(a),true,msg)
const parse=xml=>{let errors=[];const doc=new DOMParser({errorHandler:{warning:e=>errors.push(e),error:e=>errors.push(e),fatalError:e=>errors.push(e)}}).parseFromString(xml,'application/xml');eq(errors,[],'well-formed XML');return doc}
const find=(doc,tag,text)=>Array.from(doc.getElementsByTagName(tag)).find(e=>e.textContent===text)
const budget={used:59}
const limit=renderEpubManuscript(figure(owner,'A')+figure(owner,'B')+figure(owner,'C'),budget,()=>'<figure><img src="images/local.png" alt="QA"/></figure>')
eq(budget.used,62);eq((limit.match(/<img /g)||[]).length,1);yes(limit.includes('[Imagem: B]')&&limit.includes('[Imagem: C]'))
eq(renderEpubManuscript('<li>Item fora da lista</li>',{used:0},()=>''),null)
eq(renderEpubManuscript('<p>Café &amp; chá &nbsp; &copy;</p>',{used:0},()=>''),'<p>Café &amp; chá   ©</p>')
eq(renderEpubManuscript('Primeira linha\nSegunda linha',{used:0},()=>''),'<p>Primeira linha<br/>Segunda linha</p>')
eq(epubXmlEscape('A\u0001 & < > "'), 'A� &amp; &lt; &gt; &quot;')
const stub=createServer((req,res)=>{
 const u=new URL(req.url,db),p=u.pathname;res.setHeader('content-type','application/json')
 if(req.headers.authorization!=='Bearer '+token){res.statusCode=401;res.end('{}');return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p==='/rest/v1/works'){res.end(JSON.stringify([{id:wid,title:'O bosque de papel — amostra editorial',summary:'Livro fictício para demonstrar formatação.',language:'pt-BR',creator_id:u.searchParams.get('id')==='eq.'+wid?owner:foreign}]));return}
 if(p==='/rest/v1/chapters'){res.end(JSON.stringify([{chapter_number:1,title:'O começo',content:rich,notes_before:'Nota inicial: ficção.',notes_after:'Nota final: amostra.'},{chapter_number:2,title:'Continuação',content:'Texto introdutório <strong>ênfase</strong><p>Segundo parágrafo.</p>',notes_before:'',notes_after:''}]));return}
 if(p.includes('/storage/v1/object/')&&p.includes('/writer-media-private/')){calls.push(p);if(mode==='deny'){res.statusCode=403;res.end('{}');return}res.setHeader('content-type','image/webp');res.end(image);return}
 res.statusCode=404;res.end('{}')
})
const out=process.env.NOVA_QA_EXPORTS
assert.ok(out,'NOVA_QA_EXPORTS required');mkdirSync(out,{recursive:true})
await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
try{
 let ready=false;for(let i=0;i<60;i++){try{if((await fetch(origin)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,250))}
 yes(ready)
 const route=(id=wid)=>origin+'/api/works/'+id+'/export?format=epub'
 eq((await fetch(route())).status,401);eq((await fetch(route(foreign),{headers:{cookie}})).status,403);eq(calls.length,0)
 for(const scenario of ['allow','deny']){
  mode=scenario;calls=[]
  const response=await fetch(route(),{headers:{cookie}});eq(response.status,200);yes(response.headers.get('cache-control')?.includes('no-store'));eq(calls.length,1);yes(calls[0].includes(owner))
  const bytes=Buffer.from(await response.arrayBuffer()),zip=await JSZip.loadAsync(bytes)
  writeFileSync(out+'/'+(mode==='allow'?'bosque-de-papel.epub':'bosque-sem-imagem.epub'),bytes)
  const body=await zip.file('OEBPS/chapter-1.xhtml').async('string'),doc=parse(body),second=parse(await zip.file('OEBPS/chapter-2.xhtml').async('string'))
  for(const [tag,txt] of [['h1','Capítulo 1 — O começo'],['h2','O bosque de papel'],['h3','Inventário'],['h4','Depois da quebra'],['strong','negrito'],['em','itálico'],['em','ambos'],['u','palavra sublinhada'],['s','rasurada'],['mark','destacada'],['sub','2'],['sup','2'],['li','Um tinteiro'],['li','Uma lanterna'],['li','Primeiro passo'],['li','Segundo passo'],['blockquote','Uma citação do viajante.'],['pre','Linha um\n  Linha dois'],['th','Item'],['th','Valor'],['td','Dois cadernos']])yes(find(doc,tag,txt),tag+' '+txt)
  yes(find(doc,'strong','ambos').getElementsByTagName('em').length)
  eq(doc.getElementsByTagName('ul').length,2);eq(doc.getElementsByTagName('ol').length,1);eq(doc.getElementsByTagName('li').length,5);eq(doc.getElementsByTagName('br').length,1);eq(doc.getElementsByTagName('hr').length,1)
  yes(body.includes('H<sub>2</sub>O'));yes(body.includes('café &amp; estrelas ★.'));yes(body.includes('Nota inicial: ficção.'));yes(body.includes('Nota final: amostra.'));yes(body.includes('Referência em texto'));yes(body.includes('cor personalizada'))
  yes(!body.includes('example.invalid'));yes(!body.includes('font-size:24px'));yes(!body.includes('#123456'));eq(doc.getElementsByTagName('a').length,0)
  eq(find(doc,'td','Dois cadernos').getAttribute('colspan'),'2');yes(Array.from(doc.getElementsByTagName('p')).some(x=>x.getAttribute('style')==='text-align:center'));yes(Array.from(doc.getElementsByTagName('div')).some(x=>x.getAttribute('style')==='break-before:page;page-break-before:always'))
  yes(find(second,'strong','ênfase'));yes(find(second,'p','Texto introdutório ênfase'));yes(find(second,'p','Segundo parágrafo.'))
  if(scenario==='allow'){eq(doc.getElementsByTagName('img').length,1);const img=doc.getElementsByTagName('img').item(0);eq(img.getAttribute('alt'),'Ilustração das montanhas');eq(img.getAttribute('src'),'images/illustration-1.png');yes(zip.file('OEBPS/images/illustration-1.png'));eq(doc.getElementsByTagName('figcaption').item(0).textContent,'Legenda de teste');yes(body.indexOf('ANTES DA IMAGEM')<body.indexOf('<figure')&&body.indexOf('<figure')<body.indexOf('DEPOIS DA IMAGEM'))}
  else{eq(doc.getElementsByTagName('img').length,0);yes(body.includes('[Imagem: Ilustração das montanhas]'));yes(!Object.keys(zip.files).some(x=>x.endsWith('.png')))}
  yes(body.includes('[Imagem: Ilustração indisponível]'));yes(!body.includes(foreign));yes(!body.includes(owner))
 }
 console.log('PASS',checks,'EPUB rich export assertions')
}finally{app.kill();stub.closeAllConnections();stub.close()}
