import { MASCOT_SURPRISES_ENABLED } from './nova-surprises.ts'

export const NOVA_CONTEXT_VISITS_ENABLED=MASCOT_SURPRISES_ENABLED
export type ContextVisit='logo'|'sponsor'|'reader'
export const CONTEXT_CLIP:Readonly<Record<ContextVisit,'sit-perch'|'walk'>>={
 logo:'sit-perch',sponsor:'sit-perch',reader:'walk',
}
/** Separate rare decisions; the shared existing cooldown permits at most one.
 * Leave the existing 0–.18 quiet-event channel intact. */
export function chooseContextVisit(kind:ContextVisit,random:number){
 if(!Number.isFinite(random))return false
 return kind==='logo'?random>=.18&&random<.26:
  kind==='sponsor'?random>=.26&&random<.34:
  kind==='reader'?random>=.18&&random<.36:false
}
const READER_VISITOR_KEY='archiveNovaReaderMascot:v1'
export function readerVisitorKey(accountId:string|null){
 if(accountId===null)return READER_VISITOR_KEY
 if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(accountId))return READER_VISITOR_KEY+':account:'+accountId
 return null
}
type PreferenceStorage=Pick<Storage,'getItem'|'setItem'>
/** No implicit cross-account inheritance. Reader visits are always opt-in. */
export function readReaderVisitor(storage:PreferenceStorage,accountId:string|null){
 try{const key=readerVisitorKey(accountId);return key!==null&&storage.getItem(key)==='true'}catch{return false}
}
export function writeReaderVisitor(storage:PreferenceStorage,accountId:string|null,enabled:boolean){
 try{const key=readerVisitorKey(accountId);if(key===null)return false;storage.setItem(key,String(enabled));return true}catch{return false}
}
export function rectanglesOverlap(a:Pick<DOMRect,'left'|'right'|'top'|'bottom'>,b:Pick<DOMRect,'left'|'right'|'top'|'bottom'>){
 return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top
}
