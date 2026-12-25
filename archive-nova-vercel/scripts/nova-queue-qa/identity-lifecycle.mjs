// Ordinary local lifecycle tests for the project's own issued identities.
// Synthetic secret and a controlled clock only; no real token or network use.
import assert from 'node:assert/strict'
import {createHmac,randomUUID} from 'node:crypto'
import {registerHooks} from 'node:module'
const hooks=registerHooks({resolve(specifier,context,next){if(specifier==='server-only')return {url:'data:text/javascript,export%20%7B%7D',shortCircuit:true};return next(specifier,context)}})
const {issueAdmissionToken,verifyAdmissionToken}=await import('../../lib/nova-queue/token.ts')
const {createVisitorIdentity,verifyVisitorIdentity}=await import('../../lib/nova-queue/visitor.ts')
hooks.deregister()
const prev=process.env.NOVA_QUEUE_SECRET,originalClock=Date.now
const start=Date.parse('2026-12-25T12:00:00Z')
const syntheticSecret='qa-only-lifecycle-test-fixture-not-a-real-secret-key'
let now=start,checks=0
const eq=(actual,expected)=>{assert.deepEqual(actual,expected);checks++}
const advance=seconds=>{now=start+seconds*1000}
process.env.NOVA_QUEUE_SECRET=syntheticSecret
Date.now=()=>now
try{
 const id=randomUUID()
 // The issued synthetic token round-trips; compare the algorithm output to
 // the standard Node HMAC implementation, without exporting any token.
 const issued=issueAdmissionToken(id)
 const [body,signature]=issued.split('.')
 eq(signature,createHmac('sha256',syntheticSecret).update(body).digest('base64url'))
 eq(verifyAdmissionToken(issued),id)
 advance(299);eq(verifyAdmissionToken(issued),id)
 advance(300);eq(verifyAdmissionToken(issued),null)
 advance(0);const short=issueAdmissionToken(id,1);eq(verifyAdmissionToken(short),id)
 advance(1);eq(verifyAdmissionToken(short),null)
 advance(0);const visit=createVisitorIdentity()
 eq(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(visit.id),true)
 eq(verifyVisitorIdentity(visit.value),visit.id)
 const generated=new Set([visit.id])
 for(let i=0;i<32;i++){
  const v=createVisitorIdentity()
  eq(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v.id),true)
  eq(generated.has(v.id),false);generated.add(v.id)
  eq(verifyVisitorIdentity(v.value),v.id)
 }
 advance(86399);eq(verifyVisitorIdentity(visit.value),visit.id)
 advance(86400);eq(verifyVisitorIdentity(visit.value),null)
 advance(0);delete process.env.NOVA_QUEUE_SECRET
 assert.throws(()=>issueAdmissionToken(id));checks++
 assert.throws(()=>createVisitorIdentity());checks++
 console.log('Local queue identity lifecycle assertions:',checks)
}finally{Date.now=originalClock;if(prev===undefined)delete process.env.NOVA_QUEUE_SECRET;else process.env.NOVA_QUEUE_SECRET=prev}
