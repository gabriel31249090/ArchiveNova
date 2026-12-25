import assert from 'node:assert/strict'
import {DEFAULT_CUSTOM_COLORS,CUSTOM_COLORS_KEY,validateCustomColors,deriveCustomColors,colorContrast,readCustomColors,writeCustomColors,hexColor} from '../../lib/nova-custom-colors.ts'
let checks=0
function eq(a,b){assert.deepEqual(a,b);checks++}
const values=new Map()
globalThis.window={localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}}
const a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
eq(readCustomColors(a),DEFAULT_CUSTOM_COLORS)
for(const v of [null,'#abc','#001122;url(https://example.invalid)','transparent','var(--accent)','rgb(1,2,3)','#12345678','<style>'])eq(hexColor(v),null)
eq(hexColor('#AABBCC'),'#aabbcc')
eq(validateCustomColors({enabled:true,primary:'url(https://example.invalid)',secondary:'#000000',gradient:true}),DEFAULT_CUSTOM_COLORS)
eq(validateCustomColors({enabled:'true',primary:'#ffffff',secondary:'#000000',gradient:true}),DEFAULT_CUSTOM_COLORS)
const guest={enabled:true,primary:'#ff0000',secondary:'#00ff00',gradient:true},own={enabled:true,primary:'#00aaff',secondary:'#ffee11',gradient:false}
eq(writeCustomColors(null,guest),true);eq(readCustomColors(a),DEFAULT_CUSTOM_COLORS)
eq(writeCustomColors(a,own),true);eq(readCustomColors(a),own);eq(readCustomColors(b),DEFAULT_CUSTOM_COLORS);eq(readCustomColors(null),guest)
eq(values.has(CUSTOM_COLORS_KEY+':account:'+b),false)
const backgrounds={light:['#eef1e7','#fffdf5','#e2e8d7'],dark:['#151c15','#202a1e','#303c2b']}
for(const color of ['#000000','#ffffff','#ff0000','#00ff00','#0000ff','#ffff00','#ff00ff','#00ffff','#808080','#f0badd','#383838']){
 for(const mode of ['light','dark']){
  const t=deriveCustomColors({enabled:true,primary:color,secondary:'#ffff00',gradient:true},mode,backgrounds[mode])
  assert(t);checks++;for(const bg of backgrounds[mode]){assert(colorContrast(t.accent,bg)>=4.8);checks++;assert(colorContrast(t.accent2,bg)>=4.8);checks++}
  for(const fill of [t.fill,t.fill2,t.hover]){assert(colorContrast(fill,'#ffffff')>=4.8);checks++}
 }
}
eq(deriveCustomColors(DEFAULT_CUSTOM_COLORS,'light',backgrounds.light),null)
eq(deriveCustomColors(guest,'light',['url(evil)']),null)
console.log('Custom color allowlist, scope and contrast assertions:',checks)
