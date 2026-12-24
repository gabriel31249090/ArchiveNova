import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../../',import.meta.url)),origin='http://127.0.0.1:3112',db='http://127.0.0.1:3113'
let pollCalls=0,identityCalls=0,checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++}
const stub=createServer((req,res)=>{res.setHeader('content-type','application/json');if(req.url.endsWith('/nova_queue_allow_identity')){identityCalls++;res.end('true')}else if(req.url.endsWith('/nova_queue_poll')){pollCalls++;res.end(JSON.stringify({state:'waiting',position:1}))}else{res.statusCode=404;res.end('{}')}})
await new Promise(ok=>stub.listen(3113,'127.0.0.1',ok))
// Missing secret intentionally means verification cannot contact Cloudflare or accept a token.
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3112'],{cwd:root,env:{...process.env,NOVA_QUEUE_ENABLED:'true',NOVA_QUEUE_REQUIRE_CHALLENGE:'true',NOVA_QUEUE_SECRET:'qa-synthetic-secure-secret-only-32-chars',TURNSTILE_SECRET_KEY:'',NOVA_QUEUE_EXPECTED_HOSTNAME:'qa.invalid',SUPABASE_URL:db,SUPABASE_SECRET_KEY:'qa-only-secret',NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
try{
 for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
 eq((await fetch(origin+'/explore')).status,200);eq(identityCalls,0)
 const post=async body=>{const r=await fetch(origin+'/api/nova-queue',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookies:r.headers.getSetCookie()}}
 for(const b of [{},{challenge:'qa-fake'},{challenge:'x'.repeat(2049)}]){const r=await post(b);eq(r.status,403);eq(r.data.state,'challenge_required');eq(r.cookies.length,0)}
 eq(pollCalls,0);eq(identityCalls,3)
 console.log('Turnstile API fail closed checks:',checks)
}finally{app.kill();stub.close()}
