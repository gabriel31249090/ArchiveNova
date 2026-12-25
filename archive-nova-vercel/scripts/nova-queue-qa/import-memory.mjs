import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const path=process.argv[2]
const mod=path?await import(pathToFileURL(path)):await import('../../lib/bounded-multipart.ts')
const cap=4_400_000, fileBytes=4*1024*1024, section=64*1024
const encoder=new TextEncoder()
const header=encoder.encode('--qa\r\nContent-Disposition: form-data; name="file"; filename="fixture.txt"\r\nContent-Type: text/plain\r\n\r\n'), tail=encoder.encode('\r\n--qa--\r\n')
let peakBuffers=0,peakRss=0
const sample=()=>{const mem=process.memoryUsage();peakBuffers=Math.max(peakBuffers,mem.arrayBuffers);peakRss=Math.max(peakRss,mem.rss)}
const stream=()=>{
 let sent=-1
 return new ReadableStream({
  async pull(c){
   await new Promise(r=>setImmediate(r))
   if(sent===-1){c.enqueue(header);sent=0}
   else if(sent<fileBytes){const size=Math.min(section,fileBytes-sent);c.enqueue(new Uint8Array(size).fill(65));sent+=size}
   else if(sent===fileBytes){c.enqueue(tail);sent++}
   else c.close()
   sample()
  }
 })
}
global.gc?.()
const baseline=process.memoryUsage(),start=performance.now(),timer=setInterval(sample,1)
try {
 const forms=await Promise.all(Array.from({length:3},()=>mod.readBoundedMultipart(new Request('http://127.0.0.1/import',{method:'POST',body:stream(),duplex:'half',headers:{'content-type':'multipart/form-data; boundary=qa'}}),cap)))
 sample()
 for(const form of forms){
  const file=form.get('file');assert.equal(file.name,'fixture.txt');assert.equal(file.size,fileBytes);assert.equal(await file.slice(-5).text(),'AAAAA')
 }
 console.log(JSON.stringify({checks:9,concurrency:3,fileBytes,elapsedMs:+(performance.now()-start).toFixed(2),peakRssDeltaBytes:peakRss-baseline.rss,peakArrayBuffersDeltaBytes:peakBuffers-baseline.arrayBuffers,maxRssKiB:process.resourceUsage().maxRSS}))
} finally{clearInterval(timer)}
