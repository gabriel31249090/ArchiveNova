import assert from 'node:assert/strict'
import sharp from 'sharp'
import {normalizeProfileMedia,inspectProfileGif,validateProfileAnimatedWebp,PROFILE_MEDIA_UPLOAD_BYTES,PROFILE_POSTER_BYTES,PROFILE_ANIMATION_BYTES} from '../../lib/nova-profile-media-normalize.ts'
let checks=0
const ok=(x)=>{assert(x);checks++},eq=(a,b)=>{assert.equal(a,b);checks++},reject=async(fn)=>{await assert.rejects(fn);checks++}
const png=await sharp({create:{width:1100,height:700,channels:3,background:'#421f5a'}}).png().withMetadata({exif:{IFD0:{Artist:'Fictitious QA'}}}).toBuffer()
const avatar=await normalizeProfileMedia(png,'image/png','avatar')
eq(avatar.width,512);eq(avatar.height,326);eq(avatar.frames,1);eq(avatar.animation,null);eq(avatar.duration,0);ok(avatar.poster.length<=PROFILE_POSTER_BYTES);eq((await sharp(avatar.poster).metadata()).exif,undefined)
const jpg=await sharp({create:{width:1600,height:900,channels:3,background:'#dda2af'}}).jpeg().toBuffer(),banner=await normalizeProfileMedia(jpg,'image/jpeg','banner')
eq(banner.width,1280);eq(banner.height,720);eq(banner.frames,1)
const webp=await sharp({create:{width:90,height:100,channels:4,background:'#ff22a0'}}).webp().toBuffer()
eq((await normalizeProfileMedia(webp,'image/webp','avatar')).width,90)
async function gif(frames,w=64,h=45,delay=250){
 const b=Buffer.alloc(w*h*3*frames)
 for(let i=0;i<frames;i++){let start=i*w*h*3;for(let p=0;p<w*h;p++){b[start+p*3]=i%256;b[start+p*3+1]=(i*31+p%31)%256;b[start+p*3+2]=(i*13)%256}}
 return sharp(b,{raw:{width:w,height:h*frames,channels:3,pageHeight:h}}).gif({delay:new Array(frames).fill(delay),loop:0}).toBuffer()
}
const multi=await gif(4),inspect=inspectProfileGif(multi)
eq(inspect.frames,4);eq(inspect.duration,1000)
const output=await normalizeProfileMedia(multi,'image/gif','avatar')
eq(output.frames,4);eq(output.duration,1000);ok(output.poster.length<=PROFILE_POSTER_BYTES);ok(output.animation.length<=PROFILE_ANIMATION_BYTES);eq(validateProfileAnimatedWebp(output.animation),4)
eq((await sharp(output.poster).metadata()).pages,undefined);eq((await sharp(output.animation,{animated:true}).metadata()).pages,4)
const one=await gif(1);eq((await normalizeProfileMedia(one,'image/gif','avatar')).animation,null)
const fast=await gif(4,64,45,10);eq(inspectProfileGif(fast).duration,400);eq((await normalizeProfileMedia(fast,'image/gif','avatar')).duration,400)
const long=await gif(12,32,32,1500);await reject(()=>normalizeProfileMedia(long,'image/gif','avatar'))
const tooMany=await gif(61,32,32,100);await reject(()=>normalizeProfileMedia(tooMany,'image/gif','avatar'))
const huge=Buffer.from(multi);huge.writeUInt16LE(4000,6)
const apng=Buffer.concat([png.subarray(0,33),Buffer.from([0,0,0,8,97,99,84,76,0,0,0,2,0,0,0,0,0,0,0,0]),png.subarray(33)])
for(const [bytes,type] of [[Buffer.from('<svg/>'),'image/png'],[png,'image/jpeg'],[png,'image/gif'],[multi,'image/png'],[multi.subarray(0,multi.length-2),'image/gif'],[Buffer.concat([multi,Buffer.from('x')]),'image/gif'],[huge,'image/gif'],[output.animation,'image/webp'],[apng,'image/png'],[Buffer.alloc(PROFILE_MEDIA_UPLOAD_BYTES+1),'image/png'],[Buffer.from('ftypmp42'),'video/mp4']])await reject(()=>normalizeProfileMedia(bytes,type,'banner'))
await reject(()=>normalizeProfileMedia(png,'image/png','background'))
assert.throws(()=>validateProfileAnimatedWebp(Buffer.concat([output.animation,Buffer.from('x')]))) ;checks++
assert.throws(()=>validateProfileAnimatedWebp(output.poster));checks++
console.log('Profile media normalization and bounded-animation assertions:',checks)
