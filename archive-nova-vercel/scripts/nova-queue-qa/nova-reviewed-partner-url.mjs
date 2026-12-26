import assert from 'node:assert/strict'
import {reviewedPartnerUrl,normalizeReviewedPartnerInput,EXTERNAL_PARTNER_EXAMPLES} from '../../lib/nova-reviewed-partner-url.ts'
import {managedNoticeError,parseManagedPartnerState,sameNotice} from '../../lib/nova-managed-partner-notice.ts'
import {parsePartnerNotice} from '../../lib/partner-notice.ts'
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
for(const value of EXTERNAL_PARTNER_EXAMPLES)eq(reviewedPartnerUrl(value),value)
for(const value of [null,3,{},'http://www.gutenberg.org/ebooks/1342','https://gutenberg.org/ebooks/1342','https://www.gutenberg.org/','https://www.gutenberg.org/ebooks/1342?utm_source=x','https://www.gutenberg.org/ebooks/1342#example','https://www.gutenberg.org/ebooks/1342\n','https://www.gutenberg.org:443/ebooks/1342','https://www.gutenberg.org@sample.invalid/ebooks/1342','//www.gutenberg.org/ebooks/1342','https://www.gutenberg.org.example.invalid/ebooks/1342','https://openlibrary.org/works/OL82563W?next=/','https://openlibrary.org/works/OL82563W/','https://github.com/gabriel31249090/ArchiveNova/issues','https://github.com/other/repo','https://rootapp.gg/invite','https://example.invalid/',' https://www.gutenberg.org/ebooks/1342','https://www.gutenberg.org/ebooks/%31','https://www.gutenberg.org/ebooks/0001'])eq(reviewedPartnerUrl(value),null)
for(const value of EXTERNAL_PARTNER_EXAMPLES){eq(normalizeReviewedPartnerInput(value),value);eq(normalizeReviewedPartnerInput(value.slice(8)),value)}
for(const value of [null,3,{},'http://www.gutenberg.org/ebooks/1342','www.gutenberg.org/ebooks/1342?utm_source=x','rootapp.gg/invite','discord.gg/example','example.invalid','//www.gutenberg.org/ebooks/1342','www.gutenberg.org@sample.invalid/ebooks/1342','https://www.gutenberg.org/ebooks/1342#example'])eq(normalizeReviewedPartnerInput(value),null)
const internal={title:'Notice',body:'A neutral message.',destination:'partners',enabled:true}
const external={...internal,destination:'external',external_url:EXTERNAL_PARTNER_EXAMPLES[0]}
eq(managedNoticeError(external),'');eq(managedNoticeError({...external,external_url:'https://example.invalid'}).length>0,true)
eq(managedNoticeError({...internal,external_url:external.external_url}).length>0,true)
eq(parsePartnerNotice(internal),internal)
eq(parsePartnerNotice(external),external)
eq(parsePartnerNotice({...external,external_url:'https://example.invalid'}),null)
eq(parsePartnerNotice({...external,enabled:false}),null)
const state={revision:2,published:internal,draft:external,external_reviewed:false}
eq(parseManagedPartnerState(state),state)
eq(parseManagedPartnerState({...state,external_reviewed:'yes'}),null)
eq(sameNotice(external,{...external,external_url:EXTERNAL_PARTNER_EXAMPLES[1]}),false)
console.log('PASS',checks,'reviewed external URL parser checks')
