import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {sanitizeStoryHtml} from '../../lib/safe-story-html.ts'
import {safeWriterImageSrc,writerImageLayout,writerImageWidth,isWebpImage} from '../../lib/writer-image.ts'
let checks=0;const eq=(a,b)=>{assert.equal(a,b);checks++},ok=x=>{assert.ok(x);checks++}
const good='/api/writer-media/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb.webp'
eq(safeWriterImageSrc(good),good)
for(const bad of ['https://example.invalid/track.webp','//example.invalid/x.webp','data:image/svg+xml,bad','javascript:bad',good+'?secret=yes',good+'/..',good.replace('.webp','.svg'),good.replace('aaaaaaaa','../aaaaa'),good.replace('/api/','/API/'),'/api/post-media/x.png']){eq(safeWriterImageSrc(bad),null);ok(!sanitizeStoryHtml('<img src="'+bad+'">').includes('<img'))}
for(const n of [-1,0,20,50,100,999])ok(writerImageWidth(n)>=20&&writerImageWidth(n)<=100)
eq(writerImageWidth('bad'),70);eq(writerImageLayout('absolute'),'center')
const html=sanitizeStoryHtml('<figure data-writer-image="true" data-width="40" data-layout="wrap-right" style="position:fixed;width:999px" onclick="window.bad=true"><img src="'+good+'" alt="QA art" onerror="window.bad=true"><figcaption>Legenda</figcaption></figure>')
ok(html.includes('data-width="40"'));ok(html.includes('data-layout="wrap-right"'));ok(html.includes('width:40%'));ok(html.includes(good));ok(html.includes('QA art'));ok(html.includes('Legenda'));ok(!/onclick|onerror|position:fixed|999px/.test(html))
eq(sanitizeStoryHtml(html),html)
eq(isWebpImage(new Uint8Array([0,1,2])),false)
const fake=new Uint8Array(20);fake.set(new TextEncoder().encode('RIFF'),0);fake[4]=12;fake.set(new TextEncoder().encode('WEBPVP8 '),8)
eq(isWebpImage(fake),false);fake[4]=255;eq(isWebpImage(fake),false)
eq(isWebpImage(Buffer.from(readFileSync(new URL('./fixtures/writer-qa-image.b64',import.meta.url),'utf8'),'base64')),true)
console.log('Writer image sanitizer assertions:',checks)
