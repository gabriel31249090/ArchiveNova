import {privateAdImage,PRIVATE_AD_DRAFT_MAX_CHARS} from './nova-partner-draft-image.ts'

/** Local private creative drafts. Never use these records to serve real advertising. */
export const PARTNER_ASSETS = {
  none: { label: 'Sem imagem', src: '' },
  mascot: { label: 'Nova · mascote', src: '/nova-mascot/mascot.webp' },
  reading: { label: 'Nova · leitura', src: '/nova-mascot/visit-read-context-poster.webp' },
  writing: { label: 'Nova · escrita', src: '/nova-mascot/visit-writing-note-poster.webp' },
  plush: { label: 'Nova · conceito de pelúcia', src: '/nova-mascot/nova-plush-concept-preview.webp' },
} as const

export const PARTNER_PLACEMENTS = {
  LANDING_TOP: 'Landing · topo',
  HOME: 'Página inicial',
  FEED: 'Feed',
  EXPLORE: 'Explorar',
  READER: 'Leitor · fora do capítulo',
  SIDEBAR: 'Barra lateral',
} as const

export const PARTNER_DESTINATIONS = {
  none: 'Sem destino',
  home: 'Início',
  explore: 'Explorar',
  write: 'Writer',
  support: 'Apoio ao projeto',
  faq: 'FAQ',
  partners: 'Parcerias',
} as const

const DESTINATION_PATHS:Record<keyof typeof PARTNER_DESTINATIONS,string|null>={
  none:null,home:'/home',explore:'/explore',write:'/write',support:'/support',faq:'/faq',partners:'/partners',
}

/** Only explicit, same-origin public routes may be tested in a private preview. */
export function partnerDestinationPath(value:unknown):string|null {
  return own(DESTINATION_PATHS,value)?DESTINATION_PATHS[value]:null
}

export type PartnerDraft = {
  id: string
  title: string
  body: string
  format: 'BANNER' | 'POPUP'
  placement: keyof typeof PARTNER_PLACEMENTS
  image: keyof typeof PARTNER_ASSETS
  customImage?:string
  cta: string
  destination: keyof typeof PARTNER_DESTINATIONS
  starts: string
  ends: string
  status: 'DRAFT' | 'QA_READY'
  updated: string
}

const own = <T extends object>(obj:T,key:unknown): key is keyof T =>
  typeof key==='string' && Object.prototype.hasOwnProperty.call(obj,key)
const str = (value:unknown, max:number) => typeof value==='string' && value.length<=max ? value : null
const datetime = (value:unknown) => typeof value==='string' && (value==='' || (
  /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) && Number.isFinite(Date.parse(value))
)) 
export const MAX_PARTNER_DRAFTS=20
export const partnerDraftKey=(owner:string)=>'archive-nova:qa-partners:v1:'+owner

export function blankPartnerDraft(id:string):PartnerDraft {
  return {id,title:'',body:'',format:'BANNER',placement:'LANDING_TOP',image:'none',cta:'',destination:'none',starts:'',ends:'',status:'DRAFT',updated:''}
}

/** A neutral starting point, not a copy or edit of the public placement. */
export function partnerPresentationDraft(id:string):PartnerDraft {
  return {...blankPartnerDraft(id),title:'Conheça o Nova Partners',body:'Um espaço para apresentar iniciativas e projetos relacionados ao Archive Nova. Esta mensagem é uma demonstração privada, não uma campanha ativa.',cta:'Conhecer parcerias',destination:'partners'}
}

export function partnerDraftError(draft:PartnerDraft):string {
  if(!draft.title.trim()||draft.title.length>100)return 'Informe um título com até 100 caracteres.'
  if(draft.body.length>320||draft.cta.length>36)return 'Verifique os limites do texto e do botão.'
  if(!datetime(draft.starts)||!datetime(draft.ends))return 'Informe datas válidas.'
  if(draft.starts&&draft.ends&&Date.parse(draft.ends)<=Date.parse(draft.starts))return 'O fim deve ser posterior ao início.'
  if(draft.format==='POPUP'&&!['LANDING_TOP','HOME'].includes(draft.placement))return 'A prévia de pop-up só está disponível no início e na landing.'
  if(draft.destination!=='none'&&!draft.cta.trim())return 'Informe o texto do botão para o destino escolhido.'
  if(draft.destination==='none'&&draft.cta.trim())return 'Escolha um destino interno para o botão.'
  if(draft.customImage!==undefined&&!privateAdImage(draft.customImage))return 'Escolha uma imagem estática válida.'
  if(!own(PARTNER_ASSETS,draft.image)||!own(PARTNER_PLACEMENTS,draft.placement)||!own(PARTNER_DESTINATIONS,draft.destination))return 'Selecione opções válidas.'
  return ''
}

export function parsePartnerDrafts(raw:string|null):PartnerDraft[] {
  if(!raw||raw.length>PRIVATE_AD_DRAFT_MAX_CHARS)return []
  try {
    const list:unknown=JSON.parse(raw)
    if(!Array.isArray(list))return []
    const seen=new Set<string>()
    return list.slice(0,MAX_PARTNER_DRAFTS).flatMap(value=>{
      if(!value||typeof value!=='object')return []
      const row=value as Record<string,unknown>
      const id=str(row.id,64),title=str(row.title,100),body=str(row.body,320),cta=str(row.cta,36),updated=str(row.updated,40)
      if(!id||!/^[a-z0-9-]+$/i.test(id)||seen.has(id)||title===null||body===null||cta===null||updated===null||!own(PARTNER_ASSETS,row.image)||!own(PARTNER_PLACEMENTS,row.placement)||!own(PARTNER_DESTINATIONS,row.destination)||!datetime(row.starts)||!datetime(row.ends)||!['BANNER','POPUP'].includes(String(row.format))||!['DRAFT','QA_READY'].includes(String(row.status)))return []
      const draft:PartnerDraft={id,title,body,cta,updated,image:row.image,placement:row.placement,destination:row.destination,format:row.format as PartnerDraft['format'],status:row.status as PartnerDraft['status'],starts:row.starts as string,ends:row.ends as string}
      if(row.customImage!==undefined){const image=privateAdImage(row.customImage);if(!image)return [];draft.customImage=image}
      if(partnerDraftError(draft))return []
      seen.add(id)
      return [draft]
    })
  }catch{return []}
}

export function partnerSchedule(draft:PartnerDraft,now=Date.now()):string {
  if(draft.starts&&Date.parse(draft.starts)>now)return 'Programada'
  if(draft.ends&&Date.parse(draft.ends)<=now)return 'Período encerrado'
  return 'Dentro do período'
}
