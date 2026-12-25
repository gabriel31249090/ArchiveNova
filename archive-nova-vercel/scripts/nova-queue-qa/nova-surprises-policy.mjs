import assert from 'node:assert/strict'
import {chooseSurprise,cooldownReady,SURPRISE_COOLDOWN_MS,SURPRISE_DELAY_MS,SURPRISE_DURATION_MS,MASCOT_BODY_DURATION_MS,MASCOT_VISITOR_DURATION_MS} from '../../lib/nova-surprises.ts'
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
for(const [random,kind] of [[0,'comet'],[.059,'comet'],[.06,'cat'],[.119,'cat'],[.12,'book'],[.179,'book'],[.18,null],[.9,null],[-1,null],[NaN,null],[Infinity,null]])eq(chooseSurprise(random),kind)
for(const [r,location,enabled,expected] of [
[.12,'landing',true,'mascot-wave'],[.17,'landing',true,'mascot-bow'],
[.03,'shelf',true,'mascot-read-context'],[.09,'shelf',true,'mascot-sleepy'],[.17,'shelf',true,'mascot-retrieve'],[.18,'shelf',true,null],[.02,'shelf',false,null],
[.01,'teaser',true,'mascot-wave'],[.10,'teaser',true,'mascot-bow'],[.01,'teaser',false,null],
[.01,'home-teaser',true,'mascot-delight'],[.07,'home-teaser',true,'mascot-idle-free'],[.11,'home-teaser',true,'mascot-jump'],[.16,'home-teaser',true,'mascot-run-circle'],[.01,'home-teaser',false,null],
[.03,'author-shelf',true,'mascot-recommend'],[.15,'author-shelf',false,null],[.03,'lost',true,'mascot-lost'],[.03,'lost',false,null],[.13,'home',true,null]])eq(chooseSurprise(r,location,enabled),expected)
const now=2_000_000
for(const [last,result] of [[null,true],['0',true],[String(now-SURPRISE_COOLDOWN_MS),true],[String(now-SURPRISE_COOLDOWN_MS+1),false],[String(now),false],[String(now+1),false],['no',false],['-1',false]])eq(cooldownReady(last,now),result)
eq(SURPRISE_DELAY_MS,12000);eq(SURPRISE_DURATION_MS,3200);eq(MASCOT_BODY_DURATION_MS,1600);eq(MASCOT_VISITOR_DURATION_MS,2050);eq(SURPRISE_COOLDOWN_MS,1200000)
console.log('Surprise policy assertions:',checks)
