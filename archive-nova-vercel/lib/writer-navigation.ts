import {safeStoryPlainText,sanitizeStoryHtml} from './safe-story-html.ts'
export type HeadingTarget={level:number;text:string;occurrence:number}
export function normalizedHeading(value:string){return value.replace(/\s+/g,' ').trim()}
export function manuscriptHeadings(html:string):HeadingTarget[]{
 const seen=new Map<string,number>()
 return [...sanitizeStoryHtml(html||'').matchAll(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].flatMap(match=>{
  const level=Number(match[1]),text=normalizedHeading(safeStoryPlainText(match[2]))
  if(!text)return []
  const key=level+'|'+text,occurrence=(seen.get(key)||0)+1
  seen.set(key,occurrence);return [{level,text,occurrence}]
 }).slice(0,100)
}
