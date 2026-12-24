import assert from 'node:assert/strict'
import {publicLoginError} from '../../lib/auth-public-error.ts'
const common=publicLoginError({code:'invalid_credentials',status:400})
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
for(const code of ['email_not_confirmed','user_not_found','invalid_credentials','user_banned','unexpected_provider_error'])eq(publicLoginError({code,status:400}),common)
eq(publicLoginError(undefined),common)
eq(publicLoginError({status:429}),publicLoginError({code:'over_request_rate_limit'}))
eq(publicLoginError({status:429})!==common,true)
eq(publicLoginError({status:500})!==common,true)
console.log('Generic login error assertions:',checks)
