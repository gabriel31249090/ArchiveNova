import sharp from 'sharp'
import {validateStaticCoverImage} from './nova-cover-image.ts'

export type ProfileMediaKind='avatar'|'banner'
export const PROFILE_MEDIA_UPLOAD_BYTES=4*1024*1024
export const PROFILE_POSTER_BYTES=192*1024
export const PROFILE_ANIMATION_BYTES=1024*1024
const MAX_ANIM_PIXELS=20_000_000,MAX_STATIC_PIXELS=12_000_000,MAX_FRAMES=60,MAX_DURATION=10000
export const PROFILE_MEDIA_MIMES=['image/png','image/jpeg','image/webp','image/gif'] as const
const formats:Record<string,string>={'image/png':'png','image/jpeg':'jpeg','image/webp':'webp','image/gif':'gif'}
function bad():never{throw Error('PROFILE_MEDIA_INVALID')}
function ascii(b:Uint8Array,p:number,n:number){return String.fromCharCode(...b.subarray(p,p+n))}
/** Bounded structural preflight: never decode arbitrary GIF without counting
 * frames, logical screen pixels and delay. Original bytes are never stored. */
export function inspectProfileGif(b:Uint8Array){
 if(b.length<14||b.length>PROFILE_MEDIA_UPLOAD_BYTES||!['GIF87a','GIF89a'].includes(ascii(b,0,6)))return bad()
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),width=v.getUint16(6,true),height=v.getUint16(8,true)
 if(!width||!height||Math.max(width,height)>2048||width*height>MAX_ANIM_PIXELS)return bad()
 let p=13,delay=100,frames=0,sum=0,done=false
 const delays:number[]=[]
 function skip(n:number){if(p+n>b.length)return bad();p+=n}
 function subblocks(requireData=false){let data=false
  for(;;){if(p>=b.length)return bad();const size=b[p++];if(!size){if(requireData&&!data)return bad();return};data=true;skip(size)}
 }
 if(b[10]&0x80)skip(3*(2**((b[10]&7)+1)))
 while(p<b.length){
  const tag=b[p++]
  if(tag===0x3b){if(p!==b.length)return bad();done=true;break}
  if(tag===0x21){
   if(p>=b.length)return bad();const label=b[p++]
   if(label===0xf9){if(p+6>b.length||b[p]!==4||b[p+5]!==0)return bad();const raw=v.getUint16(p+2,true)*10;if(raw>MAX_DURATION)return bad();delay=Math.min(1500,Math.max(100,raw||100));p+=6}
   else if(label===0xff||label===0xfe)subblocks()
   else return bad() // no plain-text rendering or ambiguous extension
   continue
  }
  if(tag!==0x2c||p+9>b.length)return bad()
  const x=v.getUint16(p,true),y=v.getUint16(p+2,true),w=v.getUint16(p+4,true),h=v.getUint16(p+6,true),pack=b[p+8];p+=9
  if(!w||!h||x+w>width||y+h>height)return bad()
  if(pack&0x80)skip(3*(2**((pack&7)+1)))
  if(p>=b.length||b[p]<2||b[p]>8)return bad()
  p++;subblocks(true);frames++;sum+=delay;delays.push(delay);delay=100
  if(frames>MAX_FRAMES||width*height*frames>MAX_ANIM_PIXELS||sum>MAX_DURATION)return bad()
 }
 if(!done||!frames)return bad()
 return{width,height,frames,duration:frames===1?0:sum,delays}
}
/** Structural output gate for our re-encoded animation, without re-decoding
 * every HTTP read. Refuse non-WebP or unexpected/trailing chunks. */
export function validateProfileAnimatedWebp(b:Uint8Array){
 if(b.length<30||b.length>PROFILE_ANIMATION_BYTES||ascii(b,0,4)!=='RIFF'||ascii(b,8,4)!=='WEBP')return bad()
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength)
 if(v.getUint32(4,true)+8!==b.length)return bad()
 let p=12,extended=false,anim=false,frames=0
 while(p+8<=b.length){
  const tag=ascii(b,p,4),n=v.getUint32(p+4,true),end=p+8+n+(n%2)
  if(end>b.length)return bad()
  if(tag==='VP8X'){if(extended||n!==10||!(b[p+8]&2))return bad();extended=true}
  else if(tag==='ANIM'){if(!extended||anim||n!==6)return bad();anim=true}
  else if(tag==='ANMF'){if(!anim||n<16||++frames>MAX_FRAMES)return bad()}
  else return bad()
  p=end
 }
 if(!extended||!anim||frames<2||p!==b.length)return bad()
 return frames
}
type Normalized={poster:Buffer;animation:Buffer|null;width:number;height:number;frames:number;duration:number}
async function boundedPoster(input:Buffer,kind:ProfileMediaKind){
 let output:Buffer|null=null,width=0,height=0
 for(const quality of [85,70,56,40]){
  const r=await sharp(input,{limitInputPixels:MAX_STATIC_PIXELS,failOn:'warning',animated:false}).autoOrient().resize(kind==='avatar'?512:1280,kind==='avatar'?512:720,{fit:'inside',withoutEnlargement:true}).webp({quality,effort:3}).toBuffer({resolveWithObject:true})
  if(r.data.length<=PROFILE_POSTER_BYTES){output=r.data;width=r.info.width;height=r.info.height;break}
 }
 if(!output)return bad()
 validateStaticCoverImage(output,'image/webp')
 return{poster:output,width,height}
}
export async function normalizeProfileMedia(bytes:Uint8Array,mime:string,kind:ProfileMediaKind):Promise<Normalized>{
 if(!['avatar','banner'].includes(kind)||!formats[mime]||bytes.length<14||bytes.length>PROFILE_MEDIA_UPLOAD_BYTES)return bad()
 const input=Buffer.from(bytes),gif=mime==='image/gif'?inspectProfileGif(bytes):null
 if(!gif)validateStaticCoverImage(bytes,mime)
 const meta=await sharp(input,{limitInputPixels:gif?MAX_ANIM_PIXELS:MAX_STATIC_PIXELS,failOn:'warning',animated:Boolean(gif)}).metadata()
 const h=meta.pageHeight||meta.height||0,w=meta.width||0,frames=meta.pages??1
 if(meta.format!==formats[mime]||!w||!h||Math.max(w,h)>4096||w*h*(gif?frames:1)>(gif?MAX_ANIM_PIXELS:MAX_STATIC_PIXELS)||frames!==(gif?.frames??1))return bad()
 if(frames===1){const poster=await boundedPoster(input,kind);return{...poster,animation:null,frames:1,duration:0}}
 if(!gif)return bad()
 // One bounded animated WebP plus a static first-frame poster. No EXIF,
 // original application blocks, external references or original GIF bytes.
 let animation:Buffer|null=null
 const maxWidth=kind==='avatar'?384:960,maxHeight=kind==='avatar'?384:540
 for(const quality of [68,52,38]){
  const data=await sharp(input,{limitInputPixels:MAX_ANIM_PIXELS,failOn:'warning',animated:true}).resize(maxWidth,maxHeight,{fit:'inside',withoutEnlargement:true}).webp({quality,effort:3,loop:0,delay:gif.delays}).toBuffer()
  if(data.length<=PROFILE_ANIMATION_BYTES){animation=data;break}
 }
 if(!animation)return bad()
 const out=await sharp(animation,{animated:true,limitInputPixels:MAX_ANIM_PIXELS,failOn:'warning'}).metadata()
 const actual=out.pages??1
 if(actual===1){const poster=await boundedPoster(animation,kind);return{...poster,animation:null,frames:1,duration:0}}
 const parsed=validateProfileAnimatedWebp(animation),outDelays=out.delay||[]
 const duration=outDelays.reduce((sum,d)=>sum+d,0)
 if(parsed!==actual||actual>MAX_FRAMES||outDelays.length!==actual||outDelays.some(d=>d<100)||duration>MAX_DURATION||duration<actual*100)return bad()
 const poster=await boundedPoster(animation,kind)
 return{...poster,animation,frames:actual,duration}
}
