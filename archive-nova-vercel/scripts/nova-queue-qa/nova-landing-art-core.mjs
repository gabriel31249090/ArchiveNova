import assert from 'node:assert/strict'
import sharp from 'sharp'
import {normalizeLandingArt,decodeArt,parseArtState,publicArt,ART_OUTPUT_MAX,artAlt} from '../../lib/nova-landing-art.ts'
const raster=await sharp({create:{width:1800,height:600,channels:3,background:'#d861a0'}}).png().toBuffer()
const normalized=await normalizeLandingArt(raster,'image/png')
const bytes=decodeArt(normalized.image)
assert(bytes&&bytes.length<ART_OUTPUT_MAX)
const meta=await sharp(bytes).metadata()
assert.equal(meta.format,'webp');assert.equal(meta.width,1600);assert(meta.height<=1600)
const notice={title:'Synthetic notice',body:'Photo fixture',destination:'partners',enabled:true}
const art={id:normalized.id,alt:'Pink rectangle',image:normalized.image}
const state=parseArtState({revision:1,notice,art})
assert.deepEqual(publicArt(state,notice),{id:normalized.id,alt:'Pink rectangle'})
assert.equal(publicArt(state,{...notice,title:'New notice'}),null)
assert.equal(publicArt(state,null),null)
assert.equal(parseArtState({revision:1,notice:{...notice,enabled:false},art}),null)
assert.equal(publicArt(parseArtState({revision:2,notice,art:null}),notice),null)
assert.equal(decodeArt('invalid base64'),null)
assert.equal(artAlt('text\nline'),false)
await assert.rejects(()=>normalizeLandingArt(Buffer.from('not a raster'),'image/png'))
await assert.rejects(()=>normalizeLandingArt(raster,'image/svg+xml'))
await assert.rejects(()=>normalizeLandingArt(new Uint8Array(5*1024*1024),'image/png'))
console.log('PASS 13 core assertions on normalized static art and notice matching')
