import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'
import {join} from 'node:path'
const root=process.env.NOVA_HOTFIX_ROOT
if(!root)throw Error('Set path of the disposable exact-production-source checkout with candidate dependency updates')
const require=createRequire(join(root,'package.json')),JSZip=require('jszip')
const origin='http://127.0.0.1:3110',db='http://127.0.0.1:3111',id='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',user={id:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',aud:'authenticated',role:'authenticated',email:'qa@example.invalid',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()}
const claims={sub:user.id,aud:'authenticated',role:'authenticated',session_id:id,exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'}
const token=[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify(claims)).toString('base64url'),'qa-only-signature'].join('.')
const cookie='sb-127-auth-token=base64-'+Buffer.from(JSON.stringify({access_token:token,refresh_token:'qa-only',expires_at:claims.exp,expires_in:3600,token_type:'bearer',user})).toString('base64url')
let checks=0
const eq=(x,y)=>{assert.equal(x,y);checks++}
const stub=createServer((req,res)=>{const path=new URL(req.url,db).pathname;res.setHeader('content-type','application/json')
 if(path==='/auth/v1/user'){res.end(JSON.stringify(user));return}
 if(path==='/rest/v1/rpc/writer_consume_import_rate_limit'){res.end('true');return}
 if(path==='/rest/v1/rpc/get_work_detail'){res.end(JSON.stringify({work:{id,title:'Synthetic QA',visibility:'PUBLIC',summary:'QA',author_username:'qa',author_display_name:'QA',fandoms:[],tags:[]},chapters:[]}));return}
 if(path==='/rest/v1/public_work_cards'){res.end(JSON.stringify([{id,title:'Synthetic QA',visibility:'PUBLIC',status:'ONGOING',summary:'QA',author_username:'qa',author_display_name:'QA',fandoms:[],tags:[],published_at:'2026-12-01T00:00:00Z'}]));return}
 res.end('[]')
})
await new Promise(ok=>stub.listen(3111,'127.0.0.1',ok))
const app=spawn(process.execPath,[join(root,'node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port','3110'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',NEXT_TELEMETRY_DISABLED:'1'},stdio:'inherit'})
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 for(const p of ['/','/explore','/posts','/feed','/offline','/classics','/trust','/faq','/write','/dashboard']){const status=(await fetch(origin+p,{redirect:'manual'})).status;console.log('Smoke route',p,status);eq(status,200)}
 console.log('Smoke OG image');const og=await fetch(origin+'/api/og/work/'+id);eq(og.status,200);eq(og.headers.get('content-type').startsWith('image/png'),true);eq(Buffer.from(await og.arrayBuffer()).subarray(0,8).toString('hex'),'89504e470d0a1a0a')
 const post=async(name,bytes,auth=true)=>{const form=new FormData();form.set('file',new Blob([bytes]),name);const r=await fetch(origin+'/api/import-document',{method:'POST',headers:{origin,...(auth?{cookie}:{})},body:form});return {status:r.status,data:await r.json()}}
 eq((await post('qa.txt','QA',false)).status,401)
 const txt=await post('qa.txt','QA text');eq(txt.status,200);eq(txt.data.html.includes('QA text'),true)
 const html=await post('qa.html','<p>QA text</p><script>qa-marker</script>');eq(html.status,200);eq(html.data.html.includes('QA text'),true);eq(!html.data.html.includes('<script'),true)
 const z=new JSZip();for(const [p,data] of Object.entries({'[Content_Types].xml':'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>','_rels/.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>','word/document.xml':'<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>QA DOCX</w:t></w:r></w:p></w:body></w:document>'}))z.file(p,data)
 const doc=await post('qa.docx',await z.generateAsync({type:'nodebuffer'}));eq(doc.status,200);eq(doc.data.html.includes('QA DOCX'),true)
 console.log('Local candidate smoke checks:',checks)
}finally{app.kill();stub.close()}
