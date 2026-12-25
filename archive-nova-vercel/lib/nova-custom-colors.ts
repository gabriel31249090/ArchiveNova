/** Only locally stored, validated hexadecimal accents. No selectors, URLs,
 * arbitrary CSS, external resources, or customer-provided markup. */
export const CUSTOM_COLORS_KEY='archiveNovaCustomColors:v1'
export type CustomColors={enabled:boolean;primary:string;secondary:string;gradient:boolean}
export const DEFAULT_CUSTOM_COLORS:CustomColors={enabled:false,primary:'#8d1d35',secondary:'#593989',gradient:false}
export function hexColor(value:unknown):string|null{
 if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))return null
 return value.toLowerCase()
}
export function validateCustomColors(value:unknown):CustomColors{
 if(!value||typeof value!=='object'||Array.isArray(value))return {...DEFAULT_CUSTOM_COLORS}
 const v=value as Record<string,unknown>,primary=hexColor(v.primary),secondary=hexColor(v.secondary)
 if(!primary||!secondary||typeof v.enabled!=='boolean'||typeof v.gradient!=='boolean')return {...DEFAULT_CUSTOM_COLORS}
 return {enabled:v.enabled,primary,secondary,gradient:v.gradient}
}
const key=(account:string|null)=>account?CUSTOM_COLORS_KEY+':account:'+account:CUSTOM_COLORS_KEY
export function readCustomColors(account:string|null):CustomColors{
 if(typeof window==='undefined')return {...DEFAULT_CUSTOM_COLORS}
 try{return validateCustomColors(JSON.parse(window.localStorage.getItem(key(account))||'null'))}catch{return {...DEFAULT_CUSTOM_COLORS}}
}
export function writeCustomColors(account:string|null,value:CustomColors){
 if(typeof window==='undefined')return false
 try{window.localStorage.setItem(key(account),JSON.stringify(validateCustomColors(value)));return true}catch{return false}
}
function rgb(h:string){return [1,3,5].map(i=>Number.parseInt(h.slice(i,i+2),16))}
function toHex(rgb:number[]){return '#'+rgb.map(x=>Math.max(0,Math.min(255,Math.round(x))).toString(16).padStart(2,'0')).join('')}
export function mixColors(a:string,b:string,portion:number){const x=rgb(a),y=rgb(b),p=Math.max(0,Math.min(1,portion));return toHex(x.map((v,i)=>v+(y[i]-v)*p))}
export function colorContrast(a:string,b:string){
 const luminance=(v:string)=>{const c=rgb(v).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]}
 const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)
}
function readable(color:string,target:string,backgrounds:string[],ratio=4.8){
 for(let i=0;i<=100;i++){const next=mixColors(color,target,i/100);if(backgrounds.every(bg=>colorContrast(next,bg)>=ratio))return next}
 return null
}
/** Derive separate text/accent and white-label button fills from the same
 * hue. The gradient endpoints are each independently contrast-checked. */
export function deriveCustomColors(input:CustomColors,mode:'light'|'dark',backgrounds:string[]){
 const pref=validateCustomColors(input)
 if(!pref.enabled||!backgrounds.length||backgrounds.some(x=>!hexColor(x)))return null
 const textTarget=mode==='dark'?'#ffffff':'#000000'
 const required=mode==='light'?[...backgrounds,'#ffffff']:backgrounds
 const textA=readable(pref.primary,textTarget,required),textB=readable(pref.gradient?pref.secondary:pref.primary,textTarget,required)
 const fillA=readable(pref.primary,'#000000',['#ffffff']),fillB=readable(pref.gradient?pref.secondary:pref.primary,'#000000',['#ffffff'])
 if(!textA||!textB||!fillA||!fillB)return null
 const accent2=mode==='dark'?mixColors(textB,'#ffffff',.08):mixColors(textB,'#000000',.08)
 const hover=mixColors(fillB,'#000000',.08)
 return {accent:textA,accent2,fill:fillA,fill2:fillB,hover,soft:mixColors(backgrounds[1]||backgrounds[0],textA,.10),gradient:pref.gradient}
}
const props=['--accent','--accent-2','--accent-soft','--accent-fill','--accent-fill-hover','--nova-custom-gradient']
export function applyLocalCustomColors(root:HTMLElement,pref:CustomColors,mode:'light'|'dark',palette:string){
 if(!root.style||typeof getComputedStyle!=='function')return
 // Clear previous account/mode overrides before reading the new preset.
 for(const prop of props)root.style.removeProperty(prop)
 delete root.dataset.novaCustomAccent;delete root.dataset.novaCustomGradient
 if(!pref.enabled||palette==='contrast')return
 const style=getComputedStyle(root)
 const normalize=(v:string)=>{v=v.trim();return /^#[0-9a-f]{3}$/i.test(v)?'#'+v.slice(1).split('').map(x=>x+x).join(''):v}
 const colors=deriveCustomColors(pref,mode,['--bg','--surface','--surface-2'].map(k=>normalize(style.getPropertyValue(k))))
 if(!colors)return
 root.style.setProperty('--accent',colors.accent);root.style.setProperty('--accent-2',colors.accent2)
 root.style.setProperty('--accent-soft',colors.soft);root.style.setProperty('--accent-fill',colors.fill)
 root.style.setProperty('--accent-fill-hover',colors.hover);root.dataset.novaCustomAccent='true'
 if(colors.gradient){root.style.setProperty('--nova-custom-gradient',`linear-gradient(135deg,${colors.fill},${colors.fill2})`);root.dataset.novaCustomGradient='true'}
}
