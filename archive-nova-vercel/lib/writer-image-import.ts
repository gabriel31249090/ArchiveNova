import {randomBytes} from 'node:crypto'
import {DOMParser,XMLSerializer} from '@xmldom/xmldom'
import JSZip from 'jszip'
import sharp from 'sharp'
import {isWebpImage,WRITER_IMAGE_MAX_BYTES,writerImageAlt} from './writer-image.ts'

export type ImportedImage={token:string;alt:string;base64:string}
const W='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const A='http://schemas.openxmlformats.org/drawingml/2006/main'
const R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const WP='http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
const REL='http://schemas.openxmlformats.org/package/2006/relationships'
const IMAGE_TYPE=R+'/image'
const MAX_IMAGES=10,MAX_TOTAL_IMAGE_BYTES=2*1024*1024,MAX_INPUT_IMAGE_BYTES=4*1024*1024,MAX_INPUT_PIXELS=12_000_000
function xmlDocument(value:string){
 if(/<!\s*(?:DOCTYPE|ENTITY)/i.test(value))throw Error('Unsupported XML declaration')
 let invalid=false
 const doc=new DOMParser({errorHandler:{warning:()=>{},error:()=>{invalid=true},fatalError:()=>{invalid=true}}}).parseFromString(value,'application/xml')
 if(invalid||!doc.documentElement)throw Error('Invalid XML')
 return doc
}
function safeImagePath(target:string){
 const path=target.startsWith('/word/media/')?target.slice(1):target.startsWith('media/')?'word/'+target:''
 return /^word\/media\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,180}\.(?:png|jpe?g|webp)$/i.test(path)?path:null
}
function signature(bytes:Buffer){
 if(bytes.length>=8&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'png'
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'jpeg'
 if(bytes.length>=12&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'webp'
 return null
}
async function normalizeRaster(bytes:Buffer){
 const format=signature(bytes)
 if(!format||bytes.length>MAX_INPUT_IMAGE_BYTES)return null
 const input=sharp(bytes,{limitInputPixels:MAX_INPUT_PIXELS,failOn:'error'})
 const meta=await input.metadata()
 if(meta.format!==format||!meta.width||!meta.height||meta.width*meta.height>MAX_INPUT_PIXELS||(meta.pages??1)!==1)return null
 for(const quality of [82,60,40]){
  const out=await input.clone().autoOrient().resize(1600,1600,{fit:'inside',withoutEnlargement:true}).webp({quality}).toBuffer()
  if(out.length<=WRITER_IMAGE_MAX_BYTES&&isWebpImage(out))return out
 }
 return null
}
/**
 * This runs only after verifyDocxArchive. We never invoke Mammoth's image reader:
 * copy only explicitly embedded raster entries from the verified ZIP, replace
 * supported inline drawings with unguessable text markers, then run normal
 * Mammoth text/format conversion on the rewritten archive.
 */
export async function prepareDocxImages(input:Buffer):Promise<{buffer:Buffer;images:ImportedImage[];skipped:number}>{
 const zip=await JSZip.loadAsync(input),main=zip.file('word/document.xml'),relFile=zip.file('word/_rels/document.xml.rels')
 if(!main||!relFile)return {buffer:input,images:[],skipped:0}
 const doc=xmlDocument(await main.async('string')),rels=xmlDocument(await relFile.async('string'))
 const ids=new Map<string,string|null>()
 for(const rel of Array.from(rels.getElementsByTagNameNS(REL,'Relationship'))){
  const id=rel.getAttribute('Id')||'',mode=rel.getAttribute('TargetMode')
  const path=rel.getAttribute('Type')===IMAGE_TYPE&&(!mode||mode==='Internal')?safeImagePath(rel.getAttribute('Target')||''):null
  if(id)ids.set(id,ids.has(id)?null:path)
 }
 const drawings=Array.from(doc.getElementsByTagNameNS(W,'drawing'))
 const images:ImportedImage[]=[];let total=0,skipped=0,decodeAttempts=0
 const normalized=new Map<string,Buffer|null>()
 for(const drawing of drawings){
  const parent=drawing.parentNode as Element|null
  if(!parent||parent.namespaceURI!==W||parent.localName!=='r'){skipped++;continue}
  const blips=Array.from(drawing.getElementsByTagNameNS(A,'blip'))
  const id=blips.length===1&&!blips[0].getAttributeNS(R,'link')?blips[0].getAttributeNS(R,'embed'):null
  const path=id?ids.get(id):null
  const prop=drawing.getElementsByTagNameNS(WP,'docPr')[0]
  const alt=writerImageAlt(prop?.getAttribute('descr')||prop?.getAttribute('title')||'')
  let out:Buffer|null=null
  if(path&&images.length<MAX_IMAGES&&total<MAX_TOTAL_IMAGE_BYTES){
   try{
    if(!normalized.has(path)&&decodeAttempts<MAX_IMAGES){
      decodeAttempts++
      const entry=zip.file(path)
      normalized.set(path,entry?await normalizeRaster(await entry.async('nodebuffer')):null)
    }
    out=normalized.get(path)??null
   }catch{normalized.set(path,null)}
  }
  const text=doc.createElementNS(W,'w:t')
  if(out&&total+out.length<=MAX_TOTAL_IMAGE_BYTES){
   const token='NOVAIMG'+randomBytes(18).toString('hex')+'END'
   images.push({token,alt,base64:out.toString('base64')});total+=out.length
   text.appendChild(doc.createTextNode(token))
  }else{
   skipped++;text.appendChild(doc.createTextNode('[Imagem não importada'+(alt?': '+alt:'')+']'))
  }
  parent.replaceChild(text,drawing)
 }
 if(!drawings.length)return {buffer:input,images,skipped}
 zip.file('word/document.xml',new XMLSerializer().serializeToString(doc))
 return {buffer:await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}),images,skipped}
}
