import {DOMParser, XMLSerializer} from '@xmldom/xmldom'
import {sanitizeStoryHtml} from './safe-story-html.ts'
import {imageLabel,manuscriptText,type ManuscriptImage} from './writer-image-export.ts'
import {safeWriterImageSrc,writerImageAlt,writerImageLayout,writerImageWidth} from './writer-image.ts'

const xmlText=(value:string)=>value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'�')
export const epubXmlEscape=(value:string)=>xmlText(value)
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')

const blocks=new Set(['p','div','h1','h2','h3','ul','ol','blockquote','hr','pre','table','figure'])
const tags:Readonly<Record<string,string>>={
  p:'p',div:'div',h1:'h2',h2:'h3',h3:'h4',
  strong:'strong',b:'strong',em:'em',i:'em',u:'u',s:'s',strike:'s',mark:'mark',
  sup:'sup',sub:'sub',ul:'ul',ol:'ol',li:'li',blockquote:'blockquote',
  pre:'pre',code:'code',table:'table',thead:'thead',tbody:'tbody',tr:'tr',
  th:'th',td:'td',colgroup:'colgroup',
}
const allowedParents:Readonly<Record<string,readonly string[]>>={
  li:['ul','ol'],thead:['table'],tbody:['table'],colgroup:['table'],col:['colgroup'],
  tr:['table','thead','tbody'],td:['tr'],th:['tr'],
}
const allowedChildren:Readonly<Record<string,readonly string[]>>={
  ul:['li'],ol:['li'],table:['thead','tbody','tr','colgroup'],thead:['tr'],tbody:['tr'],tr:['td','th'],colgroup:['col'],
}
const inlineParents=new Set(['p','h1','h2','h3','strong','b','em','i','u','s','strike','mark','span','sup','sub','code','a'])
const alignmentTags=new Set(['p','div','h1','h2','h3','blockquote','li','th','td'])
const alignment=(element:Element)=>{
  if(!alignmentTags.has(element.tagName))return ''
  const value=element.getAttribute('style')?.match(/(?:^|;)\s*text-align\s*:\s*(left|right|center|justify)\s*(?:;|$)/i)?.[1]?.toLowerCase()
  return value?' style="text-align:'+value+'"':''
}
const spanAttrs=(element:Element)=>{
  if(element.tagName!=='td'&&element.tagName!=='th')return ''
  return ['rowspan','colspan'].map(key=>{
    const value=element.getAttribute(key)||''
    return /^\d{1,2}$/.test(value)&&Number(value)>=1&&Number(value)<=32?' '+key+'="'+Number(value)+'"':''
  }).join('')
}

export type EpubImageBudget={used:number}
type ImageMarkup=(block:ManuscriptImage)=>string

/**
 * Rebuild semantic XHTML from the existing sanitized Writer document.
 * Only fixed element names and bounded attributes are emitted; author
 * styles, links, scripts and image URLs never become active EPUB markup.
 * Images are resolved via the same bounded, owner-scoped export inventory.
 */
export function renderEpubManuscript(raw:string,budget:EpubImageBudget,renderImage:ImageMarkup):string|null{
  try{
    let invalid=false
    const clean=xmlText(sanitizeStoryHtml(raw))
    const document=new DOMParser({errorHandler:{warning:()=>{invalid=true},error:()=>{invalid=true},fatalError:()=>{invalid=true}}}).parseFromString('<book>'+clean+'</book>','application/xml')
    if(invalid||document.documentElement?.tagName!=='book')return null
    const initialUsed=budget.used
    let used=initialUsed
    const encode=epubXmlEscape
    const children=(node:Node,depth:number):string=>Array.from(node.childNodes).map(child=>render(child,depth+1)).join('')
    const boundedChildren=(node:Node,depth:number):string=>depth>64?encode(node.textContent||''):children(node,depth)
    function render(node:Node,depth:number):string{
      if(node.nodeType===3||node.nodeType===4)return encode(node.nodeValue||'')
      if(node.nodeType!==1)return ''
      if(depth>64)return encode(node.textContent||'')
      const element=node as Element,tag=element.tagName
      const parent=element.parentNode?.nodeName||''
      if(allowedParents[tag]&&!allowedParents[tag].includes(parent))throw Error('Unsupported structure')
      if(allowedChildren[tag]&&Array.from(element.childNodes).some(child=>child.nodeType===1?!allowedChildren[tag].includes(child.nodeName):child.nodeType===3&&Boolean(child.nodeValue?.trim())))throw Error('Unsupported structure')
      if(blocks.has(tag)&&inlineParents.has(parent))throw Error('Unsupported structure')
      if(tag==='br'||tag==='hr'||tag==='col')return '<'+tag+'/>'
      if(tag==='img')return '' // only canonical Writer figures can embed images
      if(tag==='figure'){
        const img=element.getElementsByTagName('img').item(0)
        const src=safeWriterImageSrc(img?.getAttribute('src'))
        const captionNode=element.getElementsByTagName('figcaption').item(0)
        const caption=captionNode?manuscriptText(new XMLSerializer().serializeToString(captionNode)):''
        if(!src)return caption?'<p>'+encode(caption)+'</p>':''
        const block:ManuscriptImage={kind:'image',src,alt:writerImageAlt(img?.getAttribute('alt')),caption,width:writerImageWidth(element.getAttribute('data-width')),layout:writerImageLayout(element.getAttribute('data-layout'))}
        return ++used<=60?renderImage(block):'<p>'+encode(imageLabel(block))+'</p>'
      }
      if(tag==='div'&&element.getAttribute('data-page-break')==='true')return '<div style="break-before:page;page-break-before:always">'+boundedChildren(element,depth)+'</div>'
      // Flatten links and other presentation-only wrappers into their visible
      // content. Never emit href, title, external URLs or user-supplied CSS.
      const output=tags[tag]
      if(!output)return boundedChildren(element,depth)
      return '<'+output+alignment(element)+spanAttrs(element)+'>'+boundedChildren(element,depth)+'</'+output+'>'
    }
    const out:string[]=[]
    let inline=''
    const flush=()=>{if(inline.trim())out.push('<p>'+inline+'</p>');inline=''}
    for(const child of Array.from(document.documentElement.childNodes)){
      if(child.nodeType===1&&blocks.has((child as Element).tagName)){flush();out.push(render(child,0))}
      else if(child.nodeType===3&&child.nodeValue?.trim())inline+=encode(child.nodeValue).replace(/\r?\n/g,'<br/>')
      else inline+=render(child,0)
    }
    flush()
    budget.used=used
    return out.join('')
  }catch{return null}
}
