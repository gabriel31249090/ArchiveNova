import assert from 'node:assert/strict'
import {createSecurityEvents} from '../../lib/nova-queue/security-events.ts'
let now=1000, lines=[], checks=0
const emit=createSecurityEvents(line=>lines.push(JSON.parse(line)),()=>now)
function eq(a,b){assert.deepEqual(a,b);checks++}
emit('queue_origin_rejected')
eq(lines.length,1)
eq(lines[0],{component:'nova_security',version:1,event:'queue_origin_rejected',suppressed_since_previous:0,count_capped:false})
for(let i=0;i<10_000;i++)emit('queue_origin_rejected')
eq(lines.length,1)
emit('queue_poll_limited')
eq(lines.length,2)
emit('user@example.invalid')
emit({secret:'must-not-log'})
eq(lines.length,2)
now+=59_999;emit('queue_origin_rejected');eq(lines.length,2)
now+=1;emit('queue_origin_rejected');eq(lines.length,3)
eq(lines.at(-1).suppressed_since_previous,10_001)
eq(lines.at(-1).count_capped,false)
for(let i=0;i<1_000_010;i++)emit('queue_origin_rejected')
now+=60_000;emit('queue_origin_rejected')
eq(lines.at(-1).suppressed_since_previous,1_000_000)
eq(lines.at(-1).count_capped,true)
const keys=['component','version','event','suppressed_since_previous','count_capped'].sort()
eq(lines.every(x=>JSON.stringify(Object.keys(x).sort())===JSON.stringify(keys)),true)
now=NaN;emit('signup_invalid_request');eq(lines.length,4)
const broken=createSecurityEvents(()=>{throw Error('sink offline')})
assert.doesNotThrow(()=>broken('queue_backend_unavailable'));checks++
console.log('Security signal assertions:',checks)
