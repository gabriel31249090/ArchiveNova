import assert from 'node:assert/strict'
import sharp from 'sharp'
import {normalizeWorkCover,COVER_DISPLAY_MAX_BYTES,COVER_THUMB_MAX_BYTES,COVER_UPLOAD_MAX_BYTES} from '../../lib/nova-cover-normalize.ts'
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const png=await sharp({create:{width:1600,height:2400,channels:3,background:'#31576b'}}).png().withMetadata({exif:{IFD0:{Artist:'Synthetic QA metadata'}}}).toBuffer()
const out=await normalizeWorkCover(png,'image/png')
eq(out.width,1600);eq(out.height,2400);eq(out.thumbWidth,360);eq(out.thumbHeight,540)
assert(out.display.length<=COVER_DISPLAY_MAX_BYTES);checks++;assert(out.thumb.length<=COVER_THUMB_MAX_BYTES);checks++
eq((await sharp(out.display).metadata()).format,'webp');eq((await sharp(out.display).metadata()).exif,undefined)
eq((await sharp(out.thumb).metadata()).pages,undefined);assert(/^#[0-9a-f]{6}$/.test(out.spineColor));checks++
const jpeg=await sharp({create:{width:400,height:600,channels:3,background:'#8d5b77'}}).jpeg().toBuffer()
const small=await normalizeWorkCover(jpeg,'image/jpeg');eq(small.width,400);eq(small.height,600);eq(small.thumbWidth,360)
const webp=await sharp({create:{width:300,height:450,channels:3,background:'#232c35'}}).webp().toBuffer()
const tiny=await normalizeWorkCover(webp,'image/webp');eq(tiny.width,300);eq(tiny.height,450);eq(tiny.thumbWidth,300)
const apngChunk=Buffer.from([0,0,0,8,97,99,84,76,0,0,0,2,0,0,0,0,0,0,0,0])
const apng=Buffer.concat([png.subarray(0,33),apngChunk,png.subarray(33)])
const animated=Buffer.alloc(26);animated.write('RIFF',0);animated.writeUInt32LE(18,4);animated.write('WEBP',8);animated.write('ANIM',12);animated.writeUInt32LE(6,16)
for(const [buffer,mime] of [[Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),'image/png'],[Buffer.from('GIF89a'),'image/gif'],[Buffer.alloc(COVER_UPLOAD_MAX_BYTES+1),'image/png'],[apng,'image/png'],[animated,'image/webp'],[Buffer.concat([png,Buffer.from('extra')]),'image/png'],[png,'image/jpeg'],[Buffer.from('ftypmp42'),'video/mp4']]){
 await assert.rejects(()=>normalizeWorkCover(buffer,mime),/COVER_INPUT_INVALID/);checks++
}
const oversize=await sharp({create:{width:4000,height:4000,channels:3,background:'#ddd'}}).png().toBuffer()
await assert.rejects(()=>normalizeWorkCover(oversize,'image/png'),/COVER_INPUT_INVALID/);checks++
console.log('Server cover raster normalization assertions:',checks)
