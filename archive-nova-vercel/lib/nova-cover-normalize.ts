import sharp from 'sharp'
import {validateStaticCoverImage} from './nova-cover-image.ts'

export const COVER_UPLOAD_MAX_BYTES=4*1024*1024
const MAX_PIXELS=12_000_000
export const COVER_DISPLAY_MAX_BYTES=512*1024
export const COVER_THUMB_MAX_BYTES=72*1024

type NormalizedCover={display:Buffer;thumb:Buffer;width:number;height:number;thumbWidth:number;thumbHeight:number;spineColor:string}
const formats:Record<string,string>={'image/png':'png','image/jpeg':'jpeg','image/webp':'webp'}
/** Server-side raster boundary for the future authorized work-cover upload.
 * Do not use caller-provided SVG, arbitrary CSS, metadata, URLs or original bytes.
 * Only static, bounded raster inputs are accepted. */
export async function normalizeWorkCover(bytes:Uint8Array,mime:string):Promise<NormalizedCover>{
 if(!formats[mime]||!bytes.length||bytes.length>COVER_UPLOAD_MAX_BYTES)throw Error('COVER_INPUT_INVALID')
 try{validateStaticCoverImage(bytes,mime)}catch{throw Error('COVER_INPUT_INVALID')}
 const source=sharp(Buffer.from(bytes),{limitInputPixels:MAX_PIXELS,failOn:'error',animated:false})
 const meta=await source.metadata().catch(()=>null)
 if(!meta||meta.format!==formats[mime]||!meta.width||!meta.height||meta.width*meta.height>MAX_PIXELS||Math.max(meta.width,meta.height)>6000||(meta.pages??1)!==1)throw Error('COVER_INPUT_INVALID')
 // Preserve orientation and aspect; prevent invisible transparent text/backgrounds.
 const raster=source.clone().autoOrient().flatten({background:'#f5efe4'})
 let display:Buffer|null=null,thumb:Buffer|null=null,width=0,height=0,thumbWidth=0,thumbHeight=0
 for(const quality of [86,76,62,48,36]){
  const rendered=await raster.clone().resize(1600,2400,{fit:'inside',withoutEnlargement:true}).webp({quality,effort:3}).toBuffer({resolveWithObject:true})
  if(rendered.data.length<=COVER_DISPLAY_MAX_BYTES){display=rendered.data;width=rendered.info.width;height=rendered.info.height;break}
 }
 if(!display)throw Error('COVER_OUTPUT_TOO_LARGE')
 for(const quality of [78,60,42,30]){
  const rendered=await sharp(display,{limitInputPixels:MAX_PIXELS,failOn:'error'}).resize(360,540,{fit:'inside',withoutEnlargement:true}).webp({quality,effort:3}).toBuffer({resolveWithObject:true})
  if(rendered.data.length<=COVER_THUMB_MAX_BYTES){thumb=rendered.data;thumbWidth=rendered.info.width;thumbHeight=rendered.info.height;break}
 }
 if(!thumb)throw Error('COVER_THUMB_TOO_LARGE')
 const pixel=await sharp(thumb).resize(1,1,{fit:'fill'}).removeAlpha().raw().toBuffer()
 const spineColor='#'+Array.from(pixel.subarray(0,3)).map(v=>v.toString(16).padStart(2,'0')).join('')
 validateStaticCoverImage(display,'image/webp');validateStaticCoverImage(thumb,'image/webp')
 return {display,thumb,width,height,thumbWidth,thumbHeight,spineColor}
}
