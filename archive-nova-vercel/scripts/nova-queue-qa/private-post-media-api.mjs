import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../../',import.meta.url)),origin='http://127.0.0.1:3100',db='http://127.0.0.1:3101'
const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',asset='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb.png',key=owner+'/'+asset,route='/api/post-media/'+key
let mode='allow',calls=0,expiry,checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const mock=createServer(async(req,res)=>{
 const path=new URL(req.url,db).pathname;res.setHeader('content-type','application/json')
 if(path==='/storage/v1/object/sign/post-media-private/'+key&&req.method==='POST'){
  calls++;let raw='';for await(const c of req)raw+=c;expiry=JSON.parse(raw).expiresIn
  if(mode==='deny'){res.statusCode=403;res.end(JSON.stringify({message:'Not allowed'}));return}
  const signedURL=mode==='wrong' ? '/object/sign/post-media-private/'+owner+'/wrong.png?token=fixture' : mode==='missing-token' ? '/object/sign/post-media-private/'+key : '/object/sign/post-media-private/'+key+'?token=fixture'
  res.end(JSON.stringify({signedURL}));return
 }
 res.statusCode=404;res.end('{}')
})
await new Promise(ok=>mock.listen(3101,'127.0.0.1',ok))
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{cwd:root,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:db,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_localtest',NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 const f=path=>fetch(origin+path,{redirect:'manual'})
 const r=await f(route);eq(r.status,307);eq(r.headers.get('location'),db+'/storage/v1/object/sign/post-media-private/'+key+'?token=fixture');eq(r.headers.get('cache-control').includes('no-store'),true);eq(r.headers.get('referrer-policy'),'no-referrer');eq(expiry,30)
 mode='deny';const denied=await f(route);eq(denied.status,404);eq(denied.headers.get('location'),null);eq(denied.headers.get('cache-control').includes('no-store'),true)
 mode='wrong';eq((await f(route)).status,404)
 mode='missing-token';eq((await f(route)).status,404)
 const before=calls;eq((await f('/api/post-media/not-a-uuid/'+asset)).status,404);eq((await f('/api/post-media/'+owner+'/file.svg')).status,404);eq(calls,before)
 console.log('Private post media HTTP assertions:',checks)
}finally{app.kill();mock.close()}
