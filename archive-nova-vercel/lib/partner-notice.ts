/** Aceita links http/https (nunca javascript: ou data:). */
export function webLink(value: unknown): string | null {
  return typeof value === 'string' && /^https?:\/\/\S+$/i.test(value) ? value : null
}

export const PARTNER_NOTICE_ROUTES = {
  partners: '/partners',
  explore: '/explore',
  faq: '/faq',
  home: '/home',
  support: '/support',
  mascot: '/mascot',
  write: '/write',
} as const

export type PartnerNotice = {
  title: string
  body: string
  destination: keyof typeof PARTNER_NOTICE_ROUTES | 'external'
  enabled: boolean
  external_url?:string
}
export function parsePartnerNotice(value: unknown): PartnerNotice | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  if (typeof row.title !== 'string' || !row.title.trim() || row.title.length > 100 ||
      typeof row.body !== 'string' || !row.body.trim() || row.body.length > 320 ||
      typeof row.destination !== 'string' ||
      (!Object.prototype.hasOwnProperty.call(PARTNER_NOTICE_ROUTES, row.destination) && row.destination!=='external') ||
      row.enabled !== true) return null
  if(row.destination==='external'){
    const external_url=webLink(row.external_url)
    return external_url?{title:row.title,body:row.body,destination:'external',enabled:true,external_url}:null
  }
  if(row.external_url!==undefined)return null
  return {title: row.title,body:row.body,destination:row.destination as keyof typeof PARTNER_NOTICE_ROUTES,enabled:true}
}
