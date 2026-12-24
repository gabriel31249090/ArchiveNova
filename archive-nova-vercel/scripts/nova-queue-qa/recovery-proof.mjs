import assert from 'node:assert/strict'
import {makeRecoveryProof,verifyRecoveryProof,recoveryEnabled,RECOVERY_TTL} from '../../lib/recovery-proof.ts'
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const id='00000000-0000-4000-8000-000000000001', other='00000000-0000-4000-8000-000000000002'
process.env.NOVA_RECOVERY_ENABLED='true'
process.env.NOVA_RECOVERY_SECRET='synthetic-qa-only-secret-32-characters-minimum'
const sid='00000000-0000-4000-8000-000000000003',now=Date.now(),p=makeRecoveryProof(id,sid,now)
eq(recoveryEnabled(),true)
eq(verifyRecoveryProof(p,id,sid,now),true)
eq(verifyRecoveryProof(p,other,sid,now),false)
eq(verifyRecoveryProof(p,id,other,now),false)
eq(verifyRecoveryProof(p,id,sid,now+RECOVERY_TTL*1000),false)
eq(verifyRecoveryProof(p,id,sid,now-1),false)
eq(verifyRecoveryProof(undefined,id,sid,now),false)
eq(verifyRecoveryProof(p+'x',id,sid,now),false)
eq(verifyRecoveryProof('x'.repeat(513),id,sid,now),false)
process.env.NOVA_RECOVERY_SECRET='short'
eq(recoveryEnabled(),false)
eq(verifyRecoveryProof(p,id,sid,now),false)
console.log('Recovery proof assertions:',checks)
