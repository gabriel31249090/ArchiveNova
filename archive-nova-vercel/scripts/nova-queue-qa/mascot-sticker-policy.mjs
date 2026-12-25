import assert from 'node:assert/strict'
import {
  MASCOT_STICKERS, MASCOT_BODY_STICKERS, MASCOT_COMMENT_STICKERS, mascotStickerDuration, encodeMascotSticker, parseMascotSticker, mascotStickerImage,
} from '../../lib/nova-mascot-stickers.ts'

let checks=0
const eq=(a,b)=>{assert.equal(a,b); checks++}
const deep=(a,b)=>{assert.deepEqual(a,b); checks++}
eq(MASCOT_STICKERS.length,6)
eq(new Set(MASCOT_STICKERS.map(item=>item.id)).size,6)
for(const {id,label} of MASCOT_STICKERS){
  for(const mode of ['still','animated']){
    const encoded=encodeMascotSticker(id,mode)
    eq(encoded,`[[nova-sticker:v1:${id}:${mode}]]`)
    deep(parseMascotSticker(encoded),{id,label,mode})
    eq(mascotStickerImage(id,mode==='animated'),`/nova-mascot/sticker-${id}${mode==='still'?'-poster':''}.webp`)
    eq(parseMascotSticker('text '+encoded),null)
    eq(parseMascotSticker(encoded+' more text'),null)
    eq(parseMascotSticker(encoded+'\n'),null)
    eq(parseMascotSticker(encoded.replace('v1','v2')),null)
    eq(parseMascotSticker(encoded.replace(id,id.toUpperCase())),null)
  }
}
for(const bad of ['<img src=x onerror=alert(1)>','https://example.invalid/evil.gif','../../private','__proto__','constructor','happy.gif','happy/../sad','happy?x=1','happy%2F','happy\u0000',null,undefined,{},[]]){
  eq(encodeMascotSticker(bad,'still'),null)
  eq(mascotStickerImage(bad,false),null)
  eq(parseMascotSticker(`[[nova-sticker:v1:${String(bad)}:animated]]`),null)
}
for(const bad of ['gif','true','still:surprised','http','constructor','__proto__','animated]]<script>',null,true]){
  eq(encodeMascotSticker('happy',bad),null)
  eq(parseMascotSticker(`[[nova-sticker:v1:happy:${String(bad)}]]`),null)
}
eq(parseMascotSticker('Amei sua história! ✦'),null)
eq(parseMascotSticker('[[nova-sticker:v1:happy:still]] [[nova-sticker:v1:sad:still]]'),null)
eq(parseMascotSticker('[[nova-sticker:v1:happy:still]]'.repeat(1000)),null)
eq(MASCOT_BODY_STICKERS.length,9)
eq(MASCOT_COMMENT_STICKERS.length,15)
eq(new Set(MASCOT_COMMENT_STICKERS.map(item=>item.id)).size,15)
for(const {id,label,asset} of MASCOT_BODY_STICKERS){
 for(const mode of ['still','animated']){
  const token=encodeMascotSticker(id,mode)
  eq(token,`[[nova-sticker:v1:${id}:${mode}]]`)
  deep(parseMascotSticker(token),{id,label,mode})
  eq(mascotStickerImage(id,mode==='animated'),`/nova-mascot/${asset}${mode==='still'?'-poster':''}.webp`)
  eq(parseMascotSticker('text '+token),null)
  eq(parseMascotSticker(token+'!'),null)
 }
 eq(mascotStickerDuration(id),1600)
}
eq(mascotStickerDuration('happy'),1000)
eq(encodeMascotSticker('body-../../escape','animated'),null)
eq(mascotStickerImage('body-wave-poster',true),null)
console.log('Sticker allowlist / plain-text fallback assertions:',checks)
