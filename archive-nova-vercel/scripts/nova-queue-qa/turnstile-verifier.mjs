import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
// Next supplies server-only in its bundler. Import the actual server function in the local fixture.
const hooks=registerHooks({resolve(specifier,context,next){if(specifier==='server-only'&&context.parentURL?.endsWith('/lib/nova-queue/turnstile.ts'))return {url:'data:text/javascript,export%20%7B%7D',shortCircuit:true};return next(specifier,context)}})
const {verifyQueueChallenge}=await import('../../lib/nova-queue/turnstile.ts');hooks.deregister()
let checks=0,calls=0,body={success:true,hostname:'qa.example.invalid',action:'nova_queue'},mode='ok'
const eq=(a,b)=>{assert.equal(a,b);checks++}
process.env.TURNSTILE_SECRET_KEY='fixture-secret-not-real';process.env.NOVA_QUEUE_EXPECTED_HOSTNAME='qa.example.invalid'
const original=globalThis.fetch
globalThis.fetch=async (url,init)=>{
 calls++;eq(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');eq(init.method,'POST');eq(init.cache,'no-store');eq(init.body.get('secret'),'fixture-secret-not-real');eq(init.body.get('response'),'fixture-challenge-token')
 if(mode==='network')throw Error('fixture offline')
 return new Response(JSON.stringify(body),{status:mode==='server-error'?503:200,headers:{'Content-Type':'application/json'}})
}
try{
 eq(await verifyQueueChallenge('fixture-challenge-token'),true)
 body={success:true,hostname:'wrong.example.invalid',action:'nova_queue'};eq(await verifyQueueChallenge('fixture-challenge-token'),false)
 body={success:true,hostname:'qa.example.invalid',action:'wrong'};eq(await verifyQueueChallenge('fixture-challenge-token'),false)
 body={success:false,'error-codes':['timeout-or-duplicate']};eq(await verifyQueueChallenge('fixture-challenge-token'),false)
 mode='network';eq(await verifyQueueChallenge('fixture-challenge-token'),false)
 mode='server-error';eq(await verifyQueueChallenge('fixture-challenge-token'),false)
 let before=calls;eq(await verifyQueueChallenge(''),false);eq(await verifyQueueChallenge('x'.repeat(2049)),false);eq(calls,before)
 delete process.env.TURNSTILE_SECRET_KEY;eq(await verifyQueueChallenge('fixture-challenge-token'),false);eq(calls,before)
 console.log('Turnstile verifier mock assertions:',checks)
}finally{globalThis.fetch=original}
