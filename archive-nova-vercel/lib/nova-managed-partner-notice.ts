import {reviewedPartnerUrl} from './nova-reviewed-partner-url.ts'
/** Shared UI parser for the administrator-managed singleton landing notice. */
export const MANAGED_PARTNER_DESTINATIONS = {
  partners: {label:'Parcerias',path:'/partners'},
  explore: {label:'Explorar',path:'/explore'},
  faq: {label:'FAQ',path:'/faq'},
  home: {label:'Início',path:'/home'},
  support: {label:'Apoio ao projeto',path:'/support'},
  mascot: {label:'Mascote',path:'/mascot'},
  write: {label:'Writer',path:'/write'},
} as const

type InternalDestination=keyof typeof MANAGED_PARTNER_DESTINATIONS
type Destination=InternalDestination|'external'
export type ManagedPartnerNotice = {title:string;body:string;destination:Destination;enabled:boolean;external_url?:string}
export type ManagedPartnerNoticeState = {revision:number;published:ManagedPartnerNotice;draft:ManagedPartnerNotice;external_reviewed?:boolean}
const owns=(value:unknown):value is InternalDestination=>typeof value==='string'&&Object.prototype.hasOwnProperty.call(MANAGED_PARTNER_DESTINATIONS,value)

/** Plain display text only; never store or render a destination URL in the copy. */
export function containsNoticeLink(value:string):boolean {
  return /https?|www\.|:\/\/|(?:[a-z0-9-]+\.)+(?:com|net|org|gg|io|app|me|link|xyz|br|co|dev|online|site|info|social|club)\b/i.test(value)
}
export function managedNoticeError(value:ManagedPartnerNotice):string {
  if(typeof value.title!=='string'||!value.title.trim()||value.title.length>100)return 'Informe um título de 1 a 100 caracteres.'
  if(typeof value.body!=='string'||!value.body.trim()||value.body.length>320)return 'Informe uma mensagem de 1 a 320 caracteres.'
  if(containsNoticeLink(value.title)||containsNoticeLink(value.body))return 'Links e endereços não são permitidos no texto do aviso.'
  if(value.destination==='external'){if(!reviewedPartnerUrl(value.external_url))return 'Use apenas uma URL HTTPS de recurso permitido, sem parâmetros ou fragmentos.'}
  else if(!owns(value.destination)||value.external_url!==undefined)return 'Selecione um destino interno permitido.'
  if(typeof value.enabled!=='boolean')return 'Estado de exibição inválido.'
  return ''
}
export function sameNotice(a:ManagedPartnerNotice,b:ManagedPartnerNotice):boolean{
  return a.title===b.title&&a.body===b.body&&a.destination===b.destination&&a.enabled===b.enabled&&a.external_url===b.external_url
}
export function parseManagedPartnerState(value:unknown):ManagedPartnerNoticeState|null {
  if(!value||typeof value!=='object'||Array.isArray(value))return null
  const row=value as Record<string,unknown>
  if(!Number.isSafeInteger(row.revision)||(row.revision as number)<1)return null
  const parse=(raw:unknown):ManagedPartnerNotice|null=>{
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return null
    const v=raw as Record<string,unknown>
    if(typeof v.title!=='string'||typeof v.body!=='string'||(!owns(v.destination)&&v.destination!=='external')||typeof v.enabled!=='boolean')return null
    const notice:ManagedPartnerNotice={title:v.title,body:v.body,destination:v.destination as Destination,enabled:v.enabled,...(v.external_url!==undefined?{external_url:v.external_url as string}:{})}
    return managedNoticeError(notice)?null:notice
  }
  const published=parse(row.published),draft=parse(row.draft)
  if(row.external_reviewed!==undefined&&typeof row.external_reviewed!=='boolean')return null
  return published&&draft?{revision:row.revision as number,published,draft, ...(typeof row.external_reviewed==='boolean'?{external_reviewed:row.external_reviewed}:{})}:null
}
