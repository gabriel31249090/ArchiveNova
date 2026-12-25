export const PROFILE_MEDIA_REASONS=[
 {key:'HARASSMENT',label:'Assédio ou intimidação'},
 {key:'HATE',label:'Discurso de ódio'},
 {key:'SEXUAL',label:'Conteúdo sexual inadequado'},
 {key:'VIOLENCE',label:'Violência ou ameaça'},
 {key:'SPAM',label:'Spam ou publicidade enganosa'},
 {key:'OTHER',label:'Outro motivo'},
] as const
export type MediaReportReason=typeof PROFILE_MEDIA_REASONS[number]['key']
export type MediaKind='avatar'|'banner'
export type ProfileMediaReport={id:string;owner_id:string;kind:MediaKind;asset_id:string;reason:MediaReportReason;details:string;status:'OPEN'|'REVIEWING';created_at:string;username:string;is_current:boolean;hidden:boolean;owner_active:boolean}
export type ProfileMediaLock={owner_id:string;kind:MediaKind;updated_at:string;username:string}
export const mediaKindLabel=(kind:MediaKind)=>kind==='avatar'?'Avatar':'Banner'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
function object(value:unknown):Record<string,unknown>|null{return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null}
function validKind(value:unknown):value is MediaKind{return value==='avatar'||value==='banner'}
function validId(value:unknown):value is string{return typeof value==='string'&&uuid.test(value)}
function validDate(value:unknown):value is string{return typeof value==='string'&&Number.isFinite(Date.parse(value))}
export function normalizeMediaReview(value:unknown){
 const payload=object(value)
 if(!payload||!Array.isArray(payload.reports)||!Array.isArray(payload.locks))return null
 const reports:ProfileMediaReport[]=[],locks:ProfileMediaLock[]=[]
 for(const item of payload.reports.slice(0,80)){
  const r=object(item);if(!r||!validId(r.id)||!validId(r.owner_id)||!validId(r.asset_id)||!validKind(r.kind)||!validDate(r.created_at)||typeof r.username!=='string'||typeof r.details!=='string'||!PROFILE_MEDIA_REASONS.some(c=>c.key===r.reason)||!['OPEN','REVIEWING'].includes(String(r.status))||typeof r.is_current!=='boolean'||typeof r.hidden!=='boolean'||typeof r.owner_active!=='boolean')continue
  reports.push(r as ProfileMediaReport)
 }
 for(const item of payload.locks.slice(0,80)){
  const r=object(item);if(!r||!validId(r.owner_id)||!validKind(r.kind)||!validDate(r.updated_at)||typeof r.username!=='string')continue
  locks.push(r as ProfileMediaLock)
 }
 return {reports,locks}
}
export function mediaReportPreview(report:ProfileMediaReport){
 if(!report.is_current||report.hidden||!report.owner_active)return null
 return '/api/profile-media/'+report.owner_id+'/'+report.kind+'?variant=poster&v='+report.asset_id
}
