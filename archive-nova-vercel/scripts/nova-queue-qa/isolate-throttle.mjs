import assert from 'node:assert/strict'
import {createPollThrottle} from '../../lib/nova-queue/isolate-poll-throttle.ts'
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const t=createPollThrottle(2,8000)
eq(t.allow('a',0),true);eq(t.allow('a',1),false);eq(t.allow('a',7999),false);eq(t.allow('a',8000),true)
eq(t.allow('b',8001),true);eq(t.allow('c',8002),true);eq(t.allow('a',8003),true)
eq(t.allow('a',8004),false);eq(t.allow('other',8005),true)
assert.throws(()=>createPollThrottle(0));checks++
console.log('Local throttle assertions:',checks)
