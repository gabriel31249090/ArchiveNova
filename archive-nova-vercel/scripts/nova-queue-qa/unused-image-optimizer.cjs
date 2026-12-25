const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3107'
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
;(async()=>{
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3107'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',NOVA_WORK_COVERS_ENABLED:'false',NOVA_PROFILE_MEDIA_ENABLED:'false'},stdio:'ignore'})
 try{
  for(let i=0;i<50;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  // The formerly working local transform (64x64 JPEG) is now closed.
  // Only synthetic local requests: never query an external target.
  for(const path of ['/nova-mascot/mascot.webp','/nova-mascot/visit-read-context.webp','/api/work-covers/cccccccc-cccc-4ccc-accc-cccccccccccc/front','/api/profile-media/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa/avatar']){
   const r=await fetch(origin+'/_next/image?url='+encodeURIComponent(path)+'&w=64&q=75')
   eq(r.status,404)
  }
  for(const path of ['/nova-mascot/mascot.webp','/nova-mascot/visit-read-context.webp','/nova-mascot/visit-recommend-poster.webp']){
   const r=await fetch(origin+path)
   eq(r.status,200);eq(r.headers.get('content-type'),'image/webp');eq((await r.arrayBuffer()).byteLength>1000,true)
  }
  eq((await fetch(origin+'/')).status,200)
  const c=await fetch(origin+'/api/work-covers/cccccccc-cccc-4ccc-accc-cccccccccccc/front')
  eq(c.status,404);eq(c.headers.get('cache-control').includes('no-store'),true)
  console.log('Unused image optimizer disabled; direct static and private gate assertions:',checks)
 }finally{app.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
