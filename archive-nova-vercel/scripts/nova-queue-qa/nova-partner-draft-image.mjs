/** Local synthetic fixture; no network, server or publication. */
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {privateAdImage,preparePrivateAdImage,PRIVATE_AD_DRAFT_MAX_CHARS} from '../../lib/nova-partner-draft-image.ts'
import {blankPartnerDraft,parsePartnerDrafts,partnerDraftError,PARTNER_PLACEMENTS} from '../../lib/nova-partner-drafts.ts'
const image=await sharp({create:{width:600,height:200,channels:3,background:'#ea94bd'}}).jpeg().toBuffer()
const uri='data:image/jpeg;base64,'+image.toString('base64')
let checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
eq(privateAdImage(uri),uri)
eq(privateAdImage(''),null)
eq(privateAdImage('data:image/png;base64,'+image.toString('base64')),null)
eq(privateAdImage('data:image/jpeg;base64,AAAA'),null)
eq(privateAdImage('https://example.invalid/image.jpg'),null)
const large=await sharp({create:{width:1201,height:200,channels:3,background:'#ea94bd'}}).jpeg().toBuffer()
eq(privateAdImage('data:image/jpeg;base64,'+large.toString('base64')),null)
let draft={...blankPartnerDraft('qa-image'),title:'Synthetic image',body:'Private preview',customImage:uri}
for(const placement of Object.keys(PARTNER_PLACEMENTS)){
 const record={...draft,placement}
 eq(partnerDraftError(record),'')
 eq(parsePartnerDrafts(JSON.stringify([record])),[record])
}
for(const placement of ['HOME','LANDING_TOP']){
 const record={...draft,format:'POPUP',placement}
 eq(partnerDraftError(record),'')
 eq(parsePartnerDrafts(JSON.stringify([record])),[record])
}
eq(parsePartnerDrafts(JSON.stringify([{...draft,customImage:'https://example.invalid/'}])),[])
eq(parsePartnerDrafts('x'.repeat(PRIVATE_AD_DRAFT_MAX_CHARS+1)),[])
const {customImage,...oldDraft}=draft
eq(parsePartnerDrafts(JSON.stringify([oldDraft])),[oldDraft])
await assert.rejects(()=>preparePrivateAdImage(new File([image],'fake.gif',{type:'image/gif'})));checks++
await assert.rejects(()=>preparePrivateAdImage(new File([new Uint8Array(5*1024*1024)],'oversized.jpeg',{type:'image/jpeg'})));checks++
await assert.rejects(()=>preparePrivateAdImage(new File(['not an image'],'fake.png',{type:'image/png'})));checks++
console.log('PASS',checks,'private image validation and all supported preview placement checks')
