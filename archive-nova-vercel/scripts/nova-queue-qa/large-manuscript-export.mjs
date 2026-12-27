/** Bounded sequential export QA. Synthetic work only; loopback only. */
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {performance} from 'node:perf_hooks'
import path from 'node:path'
const root=fileURLToPath(new URL('../../',import.meta.url)),origin='http://127.0.0.1:3100',db='http://127.0.0.1:3119'
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',wid='dddddddd-dddd-4ddd-addd-dddddddddddd',asset='cccccccc-cccc-4ccc-accc-cccccccccccc'
const user={id:owner,aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:owner,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-fixture-signature'].join('.')
const cookie='sb-127-auth-token=base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
const image=Buffer.from(readFileSync(new URL('./fixtures/writer-qa-image.b64',import.meta.url),'utf8'),'base64')
const figure='<figure data-writer-image="true" data-layout="center" data-width="70"><img src="/api/writer-media/'+owner+'/'+asset+'.webp" alt="Ilustração sintética"/><figcaption>Legenda sintética</figcaption></figure>'
let chapters=[],language="pt-BR",checks=0,reads=0,medias=0
const eq=(actual,expected)=>{assert.equal(actual,expected);checks++}
const make=(n,paras)=>Array.from({length:n},(_,i)=>{
 const ix=i+1,body=Array.from({length:paras},(_,j)=>'<p>MarcoC'+ix+'P'+(j+1)+' Café Καλημέρα Привет ★. A lua de papel seguia sobre o jardim fictício enquanto os viajantes observavam cada estrela e escreviam novas histórias. O vento passava pelas folhas e levava as palavras para o arquivo, onde uma pequena luz iluminava a noite.</p>').join('')
 return {chapter_number:ix,title:'Capítulo sintético '+ix,content:body+(ix===Math.ceil(n/2)?figure:'')+'<p>FIMCAP'+ix+'.</p>',notes_before:'INICIOCAP'+ix+' notas fictícias',notes_after:'NOTAFINAL'+ix}
})
const stub=createServer(async(req,res)=>{
 const u=new URL(req.url,db),p=u.pathname
 res.setHeader('content-type','application/json')
 if(req.headers.authorization!=='Bearer '+token){res.statusCode=401;res.end('{}');return}
 if(p==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(p==='/rest/v1/works'){res.end(JSON.stringify([{id:wid,title:'Jardim de papel — romance sintético QA',summary:'Obra de teste fictícia sem dados reais.',language,creator_id:owner}]));return}
 if(p==='/rest/v1/chapters'){reads++;res.end(JSON.stringify(chapters));return}
 if(p.includes('/storage/v1/object/')&&p.includes('/writer-media-private/')&&p.includes(owner)){medias++;res.setHeader('content-type','image/webp');res.end(image);return}
 res.statusCode=404;res.end('{}')
})
const out=process.env.NOVA_QA_EXPORTS
assert.ok(out,'NOVA_QA_EXPORTS required')
mkdirSync(out,{recursive:true})
await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
// Sample RSS of the local Next process tree, not system-wide usage.
function rssTree(pid){
 let sum=0
 try{const s=readFileSync('/proc/'+pid+'/status','utf8');sum+=Number(s.match(/^VmRSS:\s+(\d+)/m)?.[1]||0);const kids=readFileSync('/proc/'+pid+'/task/'+pid+'/children','utf8').trim();for(const child of kids.split(/\s+/).filter(Boolean))sum+=rssTree(child)}catch{}
 return sum
}
const results=[]
try{
 let ready=false
 for(let i=0;i<60;i++){try{if((await fetch(origin)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,250))}
 assert.ok(ready,'local server not ready')
 const fixtures=process.env.NOVA_QA_BASELINE==='1'?[[10,45]]:[[10,45],[30,45]]
 for(const [n,paras] of fixtures){
  chapters=make(n,paras);language=n===10?'en-US':'pt-BR'
  writeFileSync(path.join(out,'expected-'+n+'.json'),JSON.stringify({n,paras,language,chapters}))
  for(const format of ['epub','pdf']){
   reads=0;medias=0
   const before=rssTree(app.pid);let peak=before
   const timer=setInterval(()=>peak=Math.max(peak,rssTree(app.pid)),100)
   const start=performance.now()
   try{
    const response=await fetch(origin+'/api/works/'+wid+'/export?format='+format,{headers:{cookie},signal:AbortSignal.timeout(150000)})
    eq(response.status,200);eq(response.headers.get('cache-control')?.includes('no-store'),true);eq(reads,1);eq(medias,1)
    const bytes=Buffer.from(await response.arrayBuffer());eq(bytes.length>100,true)
    const ms=Math.round(performance.now()-start)
    peak=Math.max(peak,rssTree(app.pid))
    const result={chapters:n,paragraphs:n*paras,format,ms,bytes:bytes.length,rssBeforeMiB:Math.round(before/1024),rssPeakMiB:Math.round(peak/1024)}
    writeFileSync(path.join(out,'romance-'+n+'.'+format),bytes)
    results.push(result);console.log(JSON.stringify(result))
    writeFileSync(path.join(out,'metrics.json'),JSON.stringify({checks,results},null,2))
   }finally{clearInterval(timer)}
  }
 }
 console.log('Large manuscript HTTP assertions:',checks)
}finally{app.kill();stub.close()}
