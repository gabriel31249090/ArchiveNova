import assert from 'node:assert/strict'
import {chooseSurprise,cooldownReady,SURPRISE_COOLDOWN_MS,SURPRISE_DELAY_MS,SURPRISE_DURATION_MS} from '../../lib/nova-surprises.ts'
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
for(const [random,kind] of [[0,'comet'],[.059,'comet'],[.06,'cat'],[.119,'cat'],[.12,'book'],[.179,'book'],[.18,null],[.9,null],[-1,null],[NaN,null],[Infinity,null]])eq(chooseSurprise(random),kind)
const now=2_000_000
for(const [last,result] of [[null,true],['0',true],[String(now-SURPRISE_COOLDOWN_MS),true],[String(now-SURPRISE_COOLDOWN_MS+1),false],[String(now),false],[String(now+1),false],['no',false],['-1',false]])eq(cooldownReady(last,now),result)
eq(SURPRISE_DELAY_MS,12000);eq(SURPRISE_DURATION_MS,3200);eq(SURPRISE_COOLDOWN_MS,1200000)
console.log('Surprise policy assertions:',checks)
