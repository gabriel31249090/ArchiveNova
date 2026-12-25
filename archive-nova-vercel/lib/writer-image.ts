const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const objectPattern=new RegExp('^'+uuid+'/'+uuid+'\\.webp$')
export const WRITER_IMAGE_PREFIX='/api/writer-media/'
export const WRITER_IMAGE_MAX_BYTES=1024*1024
export const WRITER_IMAGE_MAX_PER_ACCOUNT=20
export function writerImageObjectName(owner:string,asset:string){
 const key=owner+'/'+asset
 return objectPattern.test(key)?key:null
}
export function safeWriterImageSrc(value:unknown):string|null{
 if(typeof value!=='string'||!value.startsWith(WRITER_IMAGE_PREFIX))return null
 const key=value.slice(WRITER_IMAGE_PREFIX.length)
 return objectPattern.test(key)?value:null
}
export const WRITER_IMAGE_LAYOUTS=['left','center','right','wrap-left','wrap-right'] as const
export type WriterImageLayout=typeof WRITER_IMAGE_LAYOUTS[number]
export function writerImageLayout(value:unknown):WriterImageLayout{
 return WRITER_IMAGE_LAYOUTS.includes(value as WriterImageLayout)?value as WriterImageLayout:'center'
}
export function writerImageWidth(value:unknown):number{
 const n=typeof value==='number'?value:typeof value==='string'&&/^\d{1,3}$/.test(value)?Number(value):70
 return Number.isFinite(n)?Math.max(20,Math.min(100,Math.round(n))):70
}
export function writerImageAlt(value:unknown){return typeof value==='string'?value.slice(0,300):''}
export function writerImageCaption(value:unknown){return typeof value==='string'?value.slice(0,500):''}
export function isWebpImage(bytes:Uint8Array):boolean{
 if(bytes.length<26||bytes.length>WRITER_IMAGE_MAX_BYTES)return false
 const signature=(i:number,s:string)=>[...s].every((c,j)=>bytes[i+j]===c.charCodeAt(0))
 const u32=(i:number)=>bytes[i]+bytes[i+1]*256+bytes[i+2]*65536+bytes[i+3]*16777216
 const dimensions=(w:number,h:number)=>w>0&&h>0&&w<=1600&&h<=1600
 if(!signature(0,'RIFF')||!signature(8,'WEBP')||u32(4)+8!==bytes.length)return false
 let offset=12,imageFound=false,extended=false
 while(offset+8<=bytes.length){
   const size=u32(offset+4),start=offset+8,end=start+size
   if(size===0||end>bytes.length||end+(size%2)>bytes.length)return false
   if(signature(offset,'VP8X')){
     if(offset!==12||extended||size!==10||bytes[start]&2)return false // never animated
     extended=true
     const w=1+bytes[start+4]+bytes[start+5]*256+bytes[start+6]*65536
     const h=1+bytes[start+7]+bytes[start+8]*256+bytes[start+9]*65536
     if(!dimensions(w,h))return false
   }else if(signature(offset,'VP8 ')){
     if(imageFound||size<10||bytes[start]&1||!signature(start+3,'\x9d\x01\x2a'))return false
     if(!dimensions((bytes[start+6]+bytes[start+7]*256)&16383,(bytes[start+8]+bytes[start+9]*256)&16383))return false
     imageFound=true
   }else if(signature(offset,'VP8L')){
     if(imageFound||size<5||bytes[start]!==47)return false
     const w=1+(bytes[start+1]|(bytes[start+2]&63)<<8),h=1+((bytes[start+2]>>6)|(bytes[start+3]<<2)|((bytes[start+4]&15)<<10))
     if(!dimensions(w,h))return false
     imageFound=true
   }else if(signature(offset,'ANIM')||signature(offset,'ANMF'))return false
   offset=end+(size%2)
 }
 return imageFound&&offset===bytes.length
}
