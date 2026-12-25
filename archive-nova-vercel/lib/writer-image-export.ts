import sharp from 'sharp'
import {sanitizeStoryHtml} from './safe-story-html.ts'
import {isWebpImage,safeWriterImageSrc,writerImageLayout,writerImageWidth,WRITER_IMAGE_MAX_BYTES,WRITER_IMAGE_PREFIX,WRITER_IMAGE_MAX_PER_ACCOUNT,type WriterImageLayout} from './writer-image.ts'

export type ManuscriptImage={kind:'image';src:string;alt:string;caption:string;width:number;layout:WriterImageLayout}
export type ManuscriptBlock=ManuscriptImage|{kind:'text';text:string}
export type ExportImage={bytes:Uint8Array;width:number;height:number}
const decode=(text:string)=>text.replace(/&nbsp;/g,' ').replace(/&quot;/g,'"').replace(/&#39;|&#x27;/gi,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&')
const attr=(html:string,name:string)=>decode(html.match(new RegExp('(?:^|\\s)'+name+'="([^"]*)"'))?.[1]||'')
export function manuscriptText(html:string){
 return decode(html.replace(/<\s*br\s*\/?>/gi,'\n').replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi,'\n').replace(/<li[^>]*>/gi,'• ').replace(/<[^>]+>/g,'')).replace(/\n{3,}/g,'\n\n').trim()
}
export function manuscriptBlocks(raw:string):ManuscriptBlock[]{
 const html=sanitizeStoryHtml(raw);const blocks:ManuscriptBlock[]=[];let cursor=0
 const append=(s:string)=>{const text=manuscriptText(s);if(text)blocks.push({kind:'text',text})}
 // The sanitizer canonicalizes writer figures and removes arbitrary image sources.
 for(const match of html.matchAll(/<figure\b([^>]*)>([\s\S]*?)<\/figure>/g)){
  append(html.slice(cursor,match.index));cursor=match.index+match[0].length
  const img=match[2].match(/<img\b([^>]*)>/),src=safeWriterImageSrc(img?attr(img[1],'src'):null)
  if(!src){append(match[2]);continue}
  const caption=manuscriptText(match[2].match(/<figcaption>([\s\S]*?)<\/figcaption>/)?.[1]||'')
  blocks.push({kind:'image',src,alt:attr(img![1],'alt'),caption,width:writerImageWidth(attr(match[1],'data-width')),layout:writerImageLayout(attr(match[1],'data-layout'))})
 }
 append(html.slice(cursor));return blocks
}
export function imageLabel(block:ManuscriptImage){return '[Imagem'+(block.alt?': '+block.alt:'')+']'+(block.caption?' — '+block.caption:'')}
export function imageAlignment(layout:WriterImageLayout){return layout==='left'||layout==='wrap-left'?'left':layout==='right'||layout==='wrap-right'?'right':'center'}
export function fittedDimensions(img:ExportImage,maxWidth:number,maxHeight:number){
 const scale=Math.min(maxWidth/img.width,maxHeight/img.height)
 return {width:Math.max(1,Math.round(img.width*scale)),height:Math.max(1,Math.round(img.height*scale))}
}
export async function loadExportImages(blocks:ManuscriptBlock[],owner:string,download:(key:string)=>Promise<Blob|null>){
 const result=new Map<string,ExportImage>();const sources=new Set(blocks.flatMap(b=>b.kind==='image'?[b.src]:[]));let attempted=0,total=0
 for(const src of sources){
  const key=safeWriterImageSrc(src)?.slice(WRITER_IMAGE_PREFIX.length)
  if(!key||!key.startsWith(owner+'/')||attempted>=WRITER_IMAGE_MAX_PER_ACCOUNT)continue
  if(total>=16*1024*1024)break
  attempted++
  try{
   const blob=await download(key);if(!blob||blob.size>WRITER_IMAGE_MAX_BYTES)continue
   const bytes=new Uint8Array(await blob.arrayBuffer());if(!isWebpImage(bytes))continue
   // Decode only bounded, previously validated raster; never fetch arbitrary URLs.
   const {data,info}=await sharp(bytes,{limitInputPixels:1600*1600,failOn:'error'}).resize({width:1024,height:1024,fit:'inside',withoutEnlargement:true}).png({compressionLevel:8}).toBuffer({resolveWithObject:true})
   if(total+data.length>16*1024*1024||data.length>4*1024*1024)continue
   total+=data.length;result.set(src,{bytes:new Uint8Array(data),width:info.width,height:info.height})
  }catch{/* An inaccessible or invalid image stays a descriptive placeholder. */}
 }
 return result
}
