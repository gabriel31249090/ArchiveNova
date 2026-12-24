import sanitizeHtml from 'sanitize-html'
import {safeWriterImageSrc,writerImageLayout,writerImageWidth,writerImageAlt} from './writer-image.ts'

// Single isomorphic allowlist for untrusted stories, collaborative drafts and imports.
// Never return raw HTML during SSR. No event handlers, active embeds, remote images or CSS URLs.
const permittedTags = [
  'p','br','strong','b','em','i','u','s','strike','mark','span','sup','sub','h1','h2','h3',
  'ul','ol','li','blockquote','hr','code','pre','a','table','thead','tbody','tr','th','td','colgroup','col','div','figure','img','figcaption',
]
const blockedContent = ['script','style','iframe','object','embed','svg','math','form','textarea','option','template','noscript','video','audio','picture']

function boundedSpan(value: string | undefined) {
  if (!value || !/^\d+$/.test(value)) return undefined
  const parsed=Number(value)
  return Number.isSafeInteger(parsed)&&parsed>=1&&parsed<=32 ? String(parsed) : undefined
}

export function sanitizeStoryHtml(value: string) {
  if (!value) return '<p></p>'
  return sanitizeHtml(value,{
    allowedTags:permittedTags,
    nonTextTags:blockedContent,
    allowedAttributes:{
      '*':['style'],
      a:['href','target','rel','title'],
      div:['data-page-break','class'],
      td:['rowspan','colspan'],
      th:['rowspan','colspan'],
      mark:['data-color'],
      figure:['class','data-writer-image','data-layout','data-width','style'],
      img:['src','alt','loading','decoding'],
    },
    allowedClasses:{div:['an-page-break'],figure:['an-writer-image']},
    allowProtocolRelative:false,
    allowedSchemes:['http','https','mailto'],
    allowedSchemesAppliedToAttributes:['href','src'],
    allowedStyles:{
      figure:{width:[/^(?:[2-9]\d|100)%$/]},
      '*':{
        'text-align':[/^(left|right|center|justify)$/i],
        'text-indent':[/^\d{1,3}(?:\.\d+)?(?:px|em|rem|%)$/i],
        'font-family':[/^[\w\s,"'\-]{1,120}$/],
        'font-size':[/^(?:1[2-9]|[2-3]\d|4[0-8])(?:\.\d+)?px$/i],
        'line-height':[/^(?:1(?:\.\d+)?|2(?:\.0|\.1|\.2)?)$/],
        color:[/^#[0-9a-f]{3,8}$/i,/^rgba?\([\d\s.,%]+\)$/i],
        'background-color':[/^#[0-9a-f]{3,8}$/i,/^rgba?\([\d\s.,%]+\)$/i],
      },
    },
    exclusiveFilter:frame=>frame.tag==='img'&&!safeWriterImageSrc(frame.attribs.src),
    transformTags:{
      figure:(_tag,attrs)=>{
        if(attrs['data-writer-image']!=='true')return {tagName:'div',attribs:{} as Record<string,string>}
        const width=writerImageWidth(attrs['data-width'])
        return {tagName:'figure',attribs:{class:'an-writer-image','data-writer-image':'true','data-width':String(width),'data-layout':writerImageLayout(attrs['data-layout']),style:`width:${width}%`}}
      },
      img:(_tag,attrs)=>({tagName:'img',attribs:{...(safeWriterImageSrc(attrs.src)?{src:safeWriterImageSrc(attrs.src)!}:{}),alt:writerImageAlt(attrs.alt),loading:'lazy',decoding:'async'}}),
      a:(_tag,attrs)=>({tagName:'a',attribs:{...(attrs.href?{href:attrs.href}:{}),...(attrs.title?{title:attrs.title}:{}),target:'_blank',rel:'noopener noreferrer nofollow',...(attrs.style?{style:attrs.style}:{})}}),
      div:(_tag,attrs)=>({tagName:'div',attribs:{...(attrs['data-page-break']==='true'?{'data-page-break':'true',class:'an-page-break'}:{}),...(attrs.style?{style:attrs.style}:{})}}),
      td:(tag,attrs)=>({tagName:tag,attribs:{...(boundedSpan(attrs.colspan)?{colspan:boundedSpan(attrs.colspan)!}:{}),...(boundedSpan(attrs.rowspan)?{rowspan:boundedSpan(attrs.rowspan)!}:{}),...(attrs.style?{style:attrs.style}:{})}}),
      th:(tag,attrs)=>({tagName:tag,attribs:{...(boundedSpan(attrs.colspan)?{colspan:boundedSpan(attrs.colspan)!}:{}),...(boundedSpan(attrs.rowspan)?{rowspan:boundedSpan(attrs.rowspan)!}:{}),...(attrs.style?{style:attrs.style}:{})}}),
      mark:(tag,attrs)=>({tagName:tag,attribs:{...(attrs['data-color']&&/^#[0-9a-f]{3,8}$/i.test(attrs['data-color'])?{'data-color':attrs['data-color']}:{}),...(attrs.style?{style:attrs.style}:{})}}),
    },
  }) || '<p></p>'
}

/** Strip markup without invoking the DOM on unsanitized HTML. */
export function safeStoryPlainText(value:string) {
  if(!value)return ''
  const clean=sanitizeStoryHtml(value)
  return sanitizeHtml(clean.replace(/<\/(?:p|div|li|h[1-3]|blockquote)>|<br\s*\/?\s*>/gi,' '),{allowedTags:[],allowedAttributes:{}})
    .replace(/&(?:nbsp|#160);/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#(?:39|x27);/gi,"'").replace(/\s+/g,' ').trim()
}
