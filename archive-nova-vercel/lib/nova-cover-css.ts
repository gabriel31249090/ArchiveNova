// Safe, declarative subset. Never inject the submitted CSS into a stylesheet,
// style attribute, HTML, CSSOM, or server-side renderer.
export const COVER_FORMATS=[{width:800,height:1200},{width:1600,height:2400},{width:2400,height:3600}] as const
export type CoverStyle={color:string;ink:string;accent:string;style:'serif'|'sans';fit:'cover'|'contain';overlay:boolean;pattern:'solid'|'gradient'|'rings'|'diagonal';border:'none'|'thin'|'double';align:'center'|'left';titleScale:number}
export type CoverCss=CoverStyle&{format:number;spine:number}
const names=['--nova-cover-width','--nova-cover-height','--nova-cover-spine-width','--nova-cover-background','--nova-cover-ink','--nova-cover-accent','--nova-cover-font','--nova-cover-fit','--nova-cover-overlay','--nova-cover-pattern','--nova-cover-border','--nova-cover-align','--nova-cover-title-scale'] as const
const color=/^#[0-9a-fA-F]{6}$/
export function serializeCoverCss(value:CoverCss){
 const {width,height}=COVER_FORMATS[value.format]
 const values=[width+'px',height+'px',Math.round(value.spine*width/1600)+'px',value.color,value.ink,value.accent,value.style,value.fit,String(value.overlay),value.pattern,value.border,value.align,value.titleScale+'%']
 return '.nova-cover {\n'+names.map((n,i)=>'  '+n+': '+values[i]+';').join('\n')+'\n}'
}
export function parseCoverCss(input:string):CoverCss{
 if(typeof input!=='string'||input.length>8192)throw Error('O CSS deve ter no máximo 8 KB.')
 const block=input.trim().match(/^\.nova-cover\s*\{([^{}]*)\}$/u)
 if(!block)throw Error('Use somente o bloco .nova-cover { ... } do modelo Nova.')
 const declarations=block[1].split(';');if(declarations.pop()?.trim())throw Error('Cada propriedade precisa terminar com ponto e vírgula.')
 const values=new Map<string,string>()
 for(const declaration of declarations){
  const m=declaration.match(/^\s*(--nova-[a-z-]+)\s*:\s*([#a-zA-Z0-9%-]+)\s*$/u)
  if(!m||!names.includes(m[1] as typeof names[number])||values.has(m[1]))throw Error('Propriedade desconhecida, duplicada ou valor não permitido. Use somente as opções do modelo.')
  values.set(m[1],m[2])
 }
 if(values.size!==names.length)throw Error('O modelo precisa conter todas as propriedades listadas.')
 const get=(i:number)=>values.get(names[i])!
 const px=(i:number)=>{const m=get(i).match(/^(\d{1,4})px$/);if(!m)throw Error('Dimensões devem ser números inteiros em px.');return Number(m[1])}
 const width=px(0),height=px(1),spineWidth=px(2),format=COVER_FORMATS.findIndex(f=>f.width===width&&f.height===height)
 if(format<0)throw Error('Resolução inválida. Use 800×1200, 1600×2400 ou 2400×3600.')
 const spine=Math.round(spineWidth*1600/width)
 if(spine<80||spine>320||Math.round(spine*width/1600)!==spineWidth)throw Error('Lombada fora das medidas permitidas.')
 for(const i of [3,4,5])if(!color.test(get(i)))throw Error('Cores devem ser hexadecimais #RRGGBB.')
 function one<T extends string>(i:number,allowed:readonly T[]):T{const value=get(i);if(!allowed.includes(value as T))throw Error('Valor não permitido para '+names[i]+'.');return value as T}
 const scaleMatch=get(12).match(/^(\d{2,3})%$/),titleScale=scaleMatch?Number(scaleMatch[1]):0
 if(titleScale<70||titleScale>130)throw Error('O tamanho do título precisa estar entre 70% e 130%.')
 return {format,spine,color:get(3),ink:get(4),accent:get(5),style:one(6,['serif','sans']),fit:one(7,['cover','contain']),overlay:one(8,['true','false'])==='true',pattern:one(9,['solid','gradient','rings','diagonal']),border:one(10,['none','thin','double']),align:one(11,['center','left']),titleScale}
}
