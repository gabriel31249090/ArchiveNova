/** Exact reviewed resource paths only: no URL normalization or external redirects. */
export const EXTERNAL_PARTNER_EXAMPLES=[
  'https://www.gutenberg.org/ebooks/1342',
  'https://openlibrary.org/works/OL82563W',
  'https://github.com/gabriel31249090/ArchiveNova',
] as const

export function reviewedPartnerUrl(value:unknown):string|null{
  if(typeof value!=='string'||value.length>200||/[\s\x00-\x1f\x7f]/.test(value))return null
  if(/^https:\/\/www\.gutenberg\.org\/ebooks\/[1-9][0-9]{0,8}$/.test(value)||
     /^https:\/\/openlibrary\.org\/works\/OL[1-9][0-9]{0,8}W$/.test(value)||
     value===EXTERNAL_PARTNER_EXAMPLES[2])return value
  return null
}

/** Editor convenience only. Persist and render only canonical reviewed resources. */
export function normalizeReviewedPartnerInput(value:unknown):string|null{
  if(typeof value!=='string')return null
  const exact=reviewedPartnerUrl(value)
  return exact??reviewedPartnerUrl('https://'+value)
}
