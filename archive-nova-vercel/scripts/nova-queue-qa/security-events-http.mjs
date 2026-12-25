// Verify the actual compiled API test log (synthetic fixtures only).
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const log=readFileSync(process.argv[2],'utf8')
assert.match(log,/HTTP route integration assertions: \d+/)
const events=log.split(/\r?\n/).filter(x=>x.startsWith('{"component":"nova_security"')).map(JSON.parse)
const names=new Set(events.map(x=>x.event))
const expected=['queue_origin_rejected','queue_invalid_request','queue_poll_limited','queue_backend_unavailable','signup_origin_rejected','signup_invalid_request','signup_reservation_rejected','signup_auth_rejected']
for(const name of expected)assert(names.has(name),name)
for(const e of events) {
 assert.equal(e.version,1)
 assert.equal(e.component,'nova_security')
 assert.deepEqual(Object.keys(e).sort(),['component','version','event','suppressed_since_previous','count_capped'].sort())
 assert(Number.isInteger(e.suppressed_since_previous)&&e.suppressed_since_previous>=0)
 assert.equal(typeof e.count_capped,'boolean')
}
for(const sensitive of ['synthetic@example.invalid','test-only-password','synthetic-32-byte-secret','sb_secret_localtest','nova_queue_visitor=','test_user','test failure','QA_FICTIONAL_PROVIDER_DETAIL'])assert(!events.some(e=>JSON.stringify(e).includes(sensitive)))
assert(!log.includes('QA_FICTIONAL_PROVIDER_DETAIL'),'raw fictional provider details reached the app log')
console.log('Compiled route security event evidence:',events.length,'records;',expected.length,'required event categories; no fixture secrets in structured records.')
