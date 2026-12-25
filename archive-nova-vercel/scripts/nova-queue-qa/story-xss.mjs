import assert from 'node:assert/strict'
import {sanitizeStoryHtml,safeStoryPlainText} from '../../lib/safe-story-html.ts'
import {chromium} from 'playwright'
import {readFileSync} from 'node:fs'
let checks=0
const ok=(v)=>{assert.ok(v);checks++}
const eq=(a,b)=>{assert.equal(a,b);checks++}
const attackFixtures=[
 '<script>window.__qaXss=1</script><p>Safe text</p>',
 '<img src=x onerror="window.__qaXss=1"><p>Safe text</p>',
 '<svg><foreignObject><img src=x onerror=window.__qaXss=1></foreignObject></svg><p>Safe text</p>',
 '<math><mtext><table><mglyph><style><img src=x onerror=window.__qaXss=1></style></mglyph></table></mtext></math><p>Safe text</p>',
 '<iframe srcdoc="<script>window.__qaXss=1</script>"></iframe><p>Safe text</p>',
 '<a href="javascript:window.__qaXss=1">Safe text</a>',
 '<a href="java&#x73;cript:window.__qaXss=1">Safe text</a>',
 '<a href="data:text/html,QA">Safe text</a>',
 '<a href="//external.invalid/qa">Safe text</a>',
 '<p style="background-image:url(https://external.invalid/qa);position:fixed;color:#123456" onmouseover="window.__qaXss=1">Safe text</p>',
 '<form action="https://external.invalid"><input name="qa"></form><p>Safe text</p>',
 '<div data-page-break="false" class="fixed-overlay" onclick="window.__qaXss=1">Safe text</div>',
 '<meta http-equiv=refresh content="0;url=https://external.invalid"><p>Safe text</p>',
 '<object data="https://external.invalid"><embed src="https://external.invalid"></object><p>Safe text</p>',
]
const sanitized=attackFixtures.map(sanitizeStoryHtml)
for(const result of sanitized){
 ok(!/<(?:script|iframe|svg|math|object|embed|img|meta|input|form)\b/i.test(result))
 ok(!/\son[a-z]+\s*=|javascript:|data:text|url\(|position\s*:/i.test(result))
 ok(!result.includes('external.invalid'))
}
const valid=sanitizeStoryHtml('<p style="text-align:center;color:#123456;font-size:20px"><strong>Safe</strong> <em>format</em> <a href="https://example.invalid">link</a><span>✓</span></p><div data-page-break="true" class="evil"></div><table><tr><td colspan="2">cell</td></tr></table>')
ok(valid.includes('<strong>Safe</strong>'));ok(valid.includes('<em>format</em>'));ok(valid.includes('text-align:center'));ok(valid.includes('font-size:20px'));ok(valid.includes('href="https://example.invalid"'));ok(valid.includes('noopener noreferrer nofollow'));ok(valid.includes('data-page-break="true"'));ok(valid.includes('class="an-page-break"'));ok(!valid.includes('class="evil"'));ok(valid.includes('colspan="2"'))
eq(safeStoryPlainText('<p>A &amp; B</p><p>C</p><script>bad</script>'),'A & B C')
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
try{
 const page=await browser.newPage()
 let externalRequests=0
 await page.route('**://external.invalid/**',route=>{externalRequests++;return route.abort()})
 await page.setContent('<main>'+sanitized.join('')+'</main>')
 await page.waitForTimeout(100)
 eq(await page.evaluate(()=>window.__qaXss),undefined)
 eq(externalRequests,0)
 eq(await page.locator('script,iframe,svg,object,embed,img,form').count(),0)
 ok((await page.locator('main').innerText()).includes('Safe text'))
}finally{await browser.close()}
// Guard against restoring raw dangerouslySetInnerHTML in the known story render surfaces.
for(const file of ['components/archive-nova-app.tsx','components/collaboration/collaboration-hub.tsx','components/collaboration/draft-review-hub.tsx','components/editor/beta-reader.tsx','components/editor/writer-experience-view.tsx','components/reader/public-work-page.tsx']){
 const source=readFileSync(new URL('../../'+file,import.meta.url),'utf8')
 const sinks=[...source.matchAll(/dangerouslySetInnerHTML=\{\{\s*__html:\s*([^}]+)/g)]
 ok(sinks.length>0);ok(sinks.every(x=>x[1].startsWith('sanitizeStoryHtml(')))
}
console.log('Story XSS sanitization assertions:',checks)
