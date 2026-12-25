// Synthetic tiny image fixtures only; mutate metadata without decoding oversized data.
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {validateStaticCoverImage,assertStaticImageDimensions} from '../../lib/nova-cover-image.ts'
let checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const reject=(f)=>{assert.throws(f,/Dimensão/);checks++}
const source=sharp({create:{width:32,height:24,channels:3,background:'#9a4264'}})
const fixtures=[
 ['image/png',await source.clone().png().toBuffer()],
 ['image/jpeg',await source.clone().jpeg().toBuffer()],
 ['image/jpeg',await source.clone().jpeg({progressive:true}).toBuffer()],
 ['image/webp',await source.clone().webp().toBuffer()],
 ['image/webp',await source.clone().webp({lossless:true}).toBuffer()],
 ['image/webp',await sharp({create:{width:32,height:24,channels:4,background:{r:20,g:50,b:90,alpha:.5}}}).webp().toBuffer()]
]
for(const [mime,bytes] of fixtures){
 validateStaticCoverImage(bytes,mime);eq(assertStaticImageDimensions(bytes,mime),{width:32,height:24})
 reject(()=>assertStaticImageDimensions(bytes,mime,31,24_000_000))
 reject(()=>assertStaticImageDimensions(bytes,mime,6000,700))
}
const png=Buffer.from(fixtures[0][1]);png.writeUInt32BE(7000,16);validateStaticCoverImage(png,'image/png');reject(()=>assertStaticImageDimensions(png,'image/png'))
const jpeg=Buffer.from(fixtures[1][1]);let pos=2
while(pos<jpeg.length){while(jpeg[pos]===255)pos++;const m=jpeg[pos++];if(m===0xc0){jpeg.writeUInt16BE(7000,pos+5);break}pos+=jpeg.readUInt16BE(pos)}
validateStaticCoverImage(jpeg,'image/jpeg');reject(()=>assertStaticImageDimensions(jpeg,'image/jpeg'))
const webp=Buffer.from(fixtures[3][1]);const vp=webp.indexOf('VP8 ');assert(vp>=0);webp.writeUInt16LE(7000,vp+8+6);validateStaticCoverImage(webp,'image/webp');reject(()=>assertStaticImageDimensions(webp,'image/webp'))
console.log('Static-image header dimension assertions:',checks)
