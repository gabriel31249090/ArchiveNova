import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import {assertStaticImageDimensions,validateStaticCoverImage} from './nova-cover-image.ts'
import {parsePartnerNotice,type PartnerNotice} from './partner-notice.ts'

export const ART_INPUT_MAX=4*1024*1024
export const ART_OUTPUT_MAX=256*1024
export const ART_MIMES=['image/jpeg','image/png','image/webp']
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const artId=(v:unknown):v is string=>typeof v==='string'&&ID.test(v)
export const artRevision=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0&&Number(v)<=2147483647
export const artAlt=(v:unknown):v is string=>typeof v==='string'&&v.length<=180&&v===v.trim()&&!/[\u0000-\u001f\u007f]/.test(v)
export type ArtInfo={id:string;alt:string}
export type ArtState={revision:number;notice:PartnerNotice|null;art:ArtInfo|null;image?:string}
export function sameNoticePayload(a:PartnerNotice,b:PartnerNotice){return a.title===b.title&&a.body===b.body&&a.destination===b.destination&&a.enabled===b.enabled&&a.external_url===b.external_url}
export function parseArtState(value:unknown):ArtState|null{
 if(!value||typeof value!=='object')return null
 const v=value as Record<string,unknown>;if(!artRevision(v.revision))return null
 const notice=parsePartnerNotice(v.notice)
 if(v.art===null)return {revision:v.revision,notice,art:null}
 if(!v.art||typeof v.art!=='object'||!notice)return null
 const a=v.art as Record<string,unknown>
 if(!artId(a.id)||!artAlt(a.alt))return null
 const result:ArtState={revision:v.revision,notice,art:{id:a.id,alt:a.alt}}
 if(typeof a.image==='string')result.image=a.image
 return result
}
export function publicArt(state:ArtState|null,notice:PartnerNotice|null):ArtInfo|null{
 return state?.notice&&notice&&sameNoticePayload(state.notice,notice)?state.art:null
}
export function decodeArt(input:unknown):Uint8Array|null{
 if(typeof input!=='string'||input.length>Math.ceil(ART_OUTPUT_MAX/3)*4||!(/^[A-Za-z0-9+/]+={0,2}$/).test(input)||input.length%4!==0)return null
 try{
  const bytes=Buffer.from(input,'base64')
  if(!bytes.length||bytes.length>ART_OUTPUT_MAX||bytes.toString('base64')!==input)return null
  validateStaticCoverImage(bytes,'image/webp');assertStaticImageDimensions(bytes,'image/webp',1600,1600*1600)
  return new Uint8Array(bytes)
 }catch{return null}
}
export async function normalizeLandingArt(bytes:Uint8Array,mime:string){
 if(!ART_MIMES.includes(mime)||!bytes.length||bytes.length>ART_INPUT_MAX)throw Error('Invalid static raster')
 validateStaticCoverImage(bytes,mime);assertStaticImageDimensions(bytes,mime,4096,12_000_000)
 const image=sharp(bytes,{limitInputPixels:12_000_000,failOn:'error',animated:false})
 const metadata=await image.metadata()
 if(!metadata.width||!metadata.height||(metadata.pages??1)!==1)throw Error('Invalid raster')
 for(const size of [1600,1200,960]){
  for(const quality of [85,72,58]){
   const out=await image.clone().autoOrient().resize(size,size,{fit:'inside',withoutEnlargement:true}).webp({quality,effort:3}).toBuffer()
   if(out.length<=ART_OUTPUT_MAX&&decodeArt(out.toString('base64')))return {id:randomUUID(),image:out.toString('base64')}
  }
 }
 throw Error('Image cannot be made small enough')
}
