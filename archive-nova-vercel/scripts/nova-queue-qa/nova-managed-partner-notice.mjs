import assert from 'node:assert/strict'
import {MANAGED_PARTNER_DESTINATIONS,containsNoticeLink,managedNoticeError,parseManagedPartnerState,sameNotice} from '../../lib/nova-managed-partner-notice.ts'
let checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const neutral={title:'Nova Partners',body:'Informações sobre uma comunidade 18+. O convite não é exibido.',enabled:true,destination:'partners'}
const base={revision:1,draft:{...neutral},published:{...neutral}}
eq(managedNoticeError(neutral),'');eq(managedNoticeError({...neutral,body:''}).length>0,true)
eq(managedNoticeError({...neutral,title:'x'.repeat(101)}).length>0,true)
eq(managedNoticeError({...neutral,body:'x'.repeat(321)}).length>0,true)
eq(managedNoticeError({...neutral,destination:'https://example.invalid'}).length>0,true)
eq(managedNoticeError({...neutral,destination:'__proto__'}).length>0,true)
eq(managedNoticeError({...neutral,enabled:false}),'')
for(const v of ['https://example.invalid','www.example.invalid','rootapp.gg/example','example.com','ftp://example.invalid','http foo'])eq(containsNoticeLink(v),true)
eq(containsNoticeLink(neutral.body),false)
eq(parseManagedPartnerState(base),base)
for(const v of [null,{}, {...base,revision:0},{...base,revision:1.2},{...base,draft:{...neutral,enabled:'true'}},{...base,published:{...neutral,destination:'//example.invalid'}},{...base,draft:{...neutral,title:'www.example.invalid'}}])eq(parseManagedPartnerState(v),null)
eq(sameNotice(neutral,{...neutral}),true)
eq(sameNotice(neutral,{...neutral,enabled:false}),false)
eq(Object.keys(MANAGED_PARTNER_DESTINATIONS).sort(),['explore','faq','home','mascot','partners','support','write'])
eq(Object.values(MANAGED_PARTNER_DESTINATIONS).every(x=>/^\/[a-z]+$/.test(x.path)),true)
console.log('PASS',checks,'managed notice parser checks')
