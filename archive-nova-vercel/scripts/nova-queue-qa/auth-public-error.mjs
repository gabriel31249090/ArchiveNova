import assert from 'node:assert/strict'
import {publicLoginError,publicLoginRetrySeconds} from '../../lib/auth-public-error.ts'
const common=publicLoginError({code:'invalid_credentials',status:400})
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
for(const code of ['email_not_confirmed','user_not_found','invalid_credentials','user_banned','unexpected_provider_error'])eq(publicLoginError({code,status:400}),common)
eq(publicLoginError(undefined),common)
eq(publicLoginError({status:429}),publicLoginError({code:'over_request_rate_limit'}))
eq(publicLoginError({status:429})!==common,true)
eq(publicLoginError({status:500})!==common,true)
eq(publicLoginRetrySeconds({status:400}),0)
eq(publicLoginRetrySeconds({status:401}),0)
eq(publicLoginRetrySeconds({status:429}),60)
eq(publicLoginRetrySeconds({code:'over_request_rate_limit'}),60)
eq(publicLoginRetrySeconds({status:500}),10)
eq(publicLoginRetrySeconds({status:503}),10)
eq(publicLoginRetrySeconds({status:0}),10)
eq(publicLoginRetrySeconds(null),10)
console.log('Generic login error assertions:',checks)
