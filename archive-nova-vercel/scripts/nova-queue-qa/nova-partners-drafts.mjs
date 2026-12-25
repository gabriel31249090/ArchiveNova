import assert from 'node:assert/strict'
import {blankPartnerDraft,partnerDraftError,parsePartnerDrafts,partnerSchedule,partnerDraftKey,MAX_PARTNER_DRAFTS,PARTNER_ASSETS} from '../../lib/nova-partner-drafts.ts'
let checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const draft={...blankPartnerDraft('qa-1'),title:'Teste de prévia',body:'Texto fictício',image:'reading'}
eq(partnerDraftError(draft),'')
eq(parsePartnerDrafts(JSON.stringify([draft])),[draft])
eq(parsePartnerDrafts('invalid'),[])
eq(parsePartnerDrafts('{}'),[])
eq(parsePartnerDrafts(JSON.stringify([{...draft,image:'https://example.invalid/'}])),[])
eq(parsePartnerDrafts(JSON.stringify([{...draft,image:'__proto__'}])),[])
eq(parsePartnerDrafts(JSON.stringify([{...draft,destination:'https://example.invalid/'}])),[])
eq(parsePartnerDrafts(JSON.stringify([{...draft,format:'LIVE'}])),[])
eq(parsePartnerDrafts(JSON.stringify([{...draft,status:'ACTIVE'}])),[])
eq(parsePartnerDrafts(JSON.stringify([draft,draft])).length,1)
eq(parsePartnerDrafts(JSON.stringify([{...draft,title:'x'.repeat(101)}])),[])
eq(parsePartnerDrafts(JSON.stringify([{...draft,format:'POPUP',placement:'READER'}])),[])
eq(parsePartnerDrafts(JSON.stringify([{...draft,starts:'2027-02-01T10:00',ends:'2027-01-01T10:00'}])),[])
eq(parsePartnerDrafts(JSON.stringify([{...draft,cta:'Teste'}])),[])
eq(parsePartnerDrafts(JSON.stringify(Array.from({length:MAX_PARTNER_DRAFTS+2},(_,i)=>({...draft,id:'qa'+i})))).length,MAX_PARTNER_DRAFTS)
eq(partnerSchedule({...draft,starts:'2027-01-01T10:00'},Date.parse('2026-01-01T10:00')),'Programada')
eq(partnerSchedule({...draft,ends:'2027-01-01T10:00'},Date.parse('2028-01-01T10:00')),'Período encerrado')
eq(partnerSchedule(draft),'Dentro do período')
eq(partnerDraftKey('a')!==partnerDraftKey('b'),true)
eq(Object.values(PARTNER_ASSETS).every(x=>!x.src||x.src.startsWith('/nova-mascot/')),true)
console.log('PASS',checks,'local QA draft checks')
