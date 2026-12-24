import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../../',import.meta.url))
const binary=process.env.K6_QA_BINARY
if(!binary)throw Error('Set K6_QA_BINARY to a verified official k6 binary')
const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3108'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_SIGNUP_ENABLED:'false',NOVA_QUEUE_ENABLED:'false',NOVA_RECOVERY_ENABLED:'false'},stdio:'ignore'})
try{
 let ready=false
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:3108/explore')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,250))}
 assert.equal(ready,true)
 const k6=spawn(binary,['run','--no-usage-report','--quiet',root+'/scripts/nova-queue-qa/k6-local-read-smoke.js'],{cwd:root,env:{...process.env,K6_NO_USAGE_REPORT:'true'},stdio:'inherit'})
 const code=await new Promise((resolve,reject)=>{k6.on('error',reject);k6.on('exit',resolve)})
 assert.equal(code,0)
}finally{app.kill()}
