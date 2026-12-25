import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readBoundedMultipart, validateMultipartHeaders, MultipartError } from '../../lib/bounded-multipart.ts'
import { verifyDocxArchive, InvalidDocx } from '../../lib/docx-guard.ts'
const require=createRequire(new URL('../../package.json',import.meta.url))
const JSZip=require('jszip')
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const rejects=async(p,klass,status)=>{await assert.rejects(p,e=>e instanceof klass&&e.status===status);checks++}
const type='multipart/form-data; boundary=qa'
const body=new TextEncoder().encode('--qa\r\nContent-Disposition: form-data; name="file"; filename="test.txt"\r\nContent-Type: text/plain\r\n\r\nHello QA\r\n--qa--\r\n')
function req(data,headers={}){return new Request('http://127.0.0.1/api/import-document',{method:'POST',body:data,headers:{'Content-Type':type,...headers},duplex:'half'})}
const form=await readBoundedMultipart(req(body),1000)
eq(await form.get('file').text(),'Hello QA')
eq(validateMultipartHeaders(req(body,{'Content-Length':String(body.length)}),1000),type)
await rejects(readBoundedMultipart(req(body,{'Content-Length':'9999'}),1000),MultipartError,413)
await rejects(readBoundedMultipart(req(body,{'Content-Length':'abc'}),1000),MultipartError,400)
await rejects(readBoundedMultipart(req(body,{'Content-Type':'text/plain'}),1000),MultipartError,415)
await rejects(readBoundedMultipart(req(body,{'Content-Type':'multipart/form-data'}),1000),MultipartError,415)
await rejects(readBoundedMultipart(req(new Uint8Array(1024)),512),MultipartError,413)
await rejects(readBoundedMultipart(req(new Uint8Array(1024),{'Content-Length':'1'}),512),MultipartError,413)
await rejects(readBoundedMultipart(req(new TextEncoder().encode('garbage')),1000),MultipartError,400)
let stopped=false
const oversized=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(100));},cancel(){stopped=true}})
await rejects(readBoundedMultipart(req(oversized),250),MultipartError,413)
eq(stopped,true)
const exact=req(new ReadableStream({start(c){for(const byte of body)c.enqueue(Uint8Array.of(byte));c.close()}}))
eq(await (await readBoundedMultipart(exact,body.length)).get('file').text(),'Hello QA')
eq(exact.body.locked,false)
let overflowCancelled=false
const overflowReq=req(new ReadableStream({pull(c){c.enqueue(new Uint8Array(100))},cancel(){overflowCancelled=true}}),{'Content-Length':'1'})
await rejects(readBoundedMultipart(overflowReq,199),MultipartError,413)
eq(overflowCancelled,true)
eq(overflowReq.body.locked,false)
const failed=req(new ReadableStream({pull(c){c.error(new Error('synthetic interrupted upload'))}}))
await rejects(readBoundedMultipart(failed,1000),MultipartError,400)
eq(failed.body.locked,false)
const malformed=req(new TextEncoder().encode('bad boundary'))
await rejects(readBoundedMultipart(malformed,1000),MultipartError,400)
eq(malformed.body.locked,false)

async function zip(files){const z=new JSZip();for(const [name,data] of Object.entries(files))z.file(name,data);return z.generateAsync({type:'nodebuffer',compression:'DEFLATE'})}
const valid={'[Content_Types].xml':'<Types/>','word/document.xml':'<document>synthetic</document>'}
await verifyDocxArchive(await zip(valid));checks++
await rejects(verifyDocxArchive(await zip({'unrelated.txt':'test'})),InvalidDocx,415)
await rejects(verifyDocxArchive(Buffer.from('not archive')),InvalidDocx,415)
await rejects(verifyDocxArchive(await zip({...valid,'word/large.xml':'x'.repeat(9*1024*1024)})),InvalidDocx,413)
const many={...valid};for(let i=0;i<1001;i++)many['word/qa'+i+'.xml']='x'
await rejects(verifyDocxArchive(await zip(many)),InvalidDocx,413)
console.log('Import guard assertions:',checks)
