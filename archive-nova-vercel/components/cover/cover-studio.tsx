'use client'

import { useUiLocale, UiLanguageSwitch } from '@/components/shared/ui-locale'

import Link from 'next/link'
import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties } from 'react'
import { COVER_FORMATS,parseCoverCss,serializeCoverCss,type CoverStyle } from '@/lib/nova-cover-css'
import { MAX_COVER_BYTES,validateStaticCoverImage,assertStaticImageDimensions } from '@/lib/nova-cover-image'

type Face='front'|'back'|'spine'
type Art={image:HTMLCanvasElement;width:number;height:number}
type Design=CoverStyle&{title:string;author:string;summary:string;spine:string}
const DEFAULT:Design={title:'Minha próxima história',author:'',summary:'',spine:'',color:'#55364d',ink:'#f9ead1',accent:'#c3a27a',style:'serif',fit:'cover',overlay:true,pattern:'solid',border:'thin',align:'center',titleScale:100}
function wrap(ctx:CanvasRenderingContext2D,text:string,width:number,maxLines:number):string[]{
 const lines:string[]=[];let line=''
 for(const word of text.trim().split(/\s+/u).filter(Boolean)){
  const parts:string[]=[];let piece=''
  for(const char of word){if(piece&&ctx.measureText(piece+char).width>width){parts.push(piece);piece=char}else piece+=char}
  if(piece)parts.push(piece)
  for(const part of parts){const candidate=line?line+' '+part:part;if(line&&ctx.measureText(candidate).width>width){lines.push(line);line=part}else line=candidate;if(lines.length>=maxLines)return lines}
 }
 if(line&&lines.length<maxLines)lines.push(line);return lines
}
function drawCover(ctx:CanvasRenderingContext2D,w:number,h:number,face:Face,design:Design,art:Art|null){
 ctx.clearRect(0,0,w,h);ctx.fillStyle=design.color;ctx.fillRect(0,0,w,h)
 if(design.pattern==='gradient'){const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,design.color);g.addColorStop(1,design.accent);ctx.fillStyle=g;ctx.fillRect(0,0,w,h)}
 if(design.pattern==='rings'||design.pattern==='diagonal'){
  ctx.save();ctx.strokeStyle=design.accent;ctx.globalAlpha=.28;ctx.lineWidth=Math.max(1,w*.004)
  if(design.pattern==='rings'){for(let i=1;i<=12;i++){ctx.beginPath();ctx.ellipse(w*.5,h*.49,w*.036*i,h*.028*i,0,0,Math.PI*2);ctx.stroke()}}
  else{for(let i=-h;i<w;i+=w*.14){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i+h,h);ctx.stroke()}}
  ctx.restore()
 }
 if(art){
  const scale=(design.fit==='cover'?Math.max:Math.min)(w/art.width,h/art.height),dw=art.width*scale,dh=art.height*scale
  ctx.drawImage(art.image,(w-dw)/2,(h-dh)/2,dw,dh)
 }
 const withText=!art||design.overlay
 if(!withText)return
 const gradient=ctx.createLinearGradient(0,0,w,h);gradient.addColorStop(0,'rgba(0,0,0,.06)');gradient.addColorStop(1,art?'rgba(0,0,0,.68)':'rgba(0,0,0,.25)');ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h)
 const family=design.style==='serif'?'Georgia, serif':'Arial, sans-serif'
 ctx.fillStyle=design.ink;ctx.strokeStyle=design.ink;ctx.textAlign='center';ctx.textBaseline='middle'
 if(face==='spine'){
  ctx.lineWidth=Math.max(1,w*.018);ctx.strokeRect(w*.14,w*.14,w*.72,h-w*.28)
  ctx.save();ctx.translate(w*.5,h*.5);ctx.rotate(Math.PI/2);ctx.font='bold '+Math.max(8,w*.24)+'px '+family
  const lines=wrap(ctx,design.spine||design.title,h*.79,1);ctx.fillText(lines[0]||' ',0,0,h*.79);ctx.restore();return
 }
 if(design.border!=='none'){ctx.lineWidth=Math.max(1,w*.003);ctx.globalAlpha=.65;ctx.strokeRect(w*.065,h*.045,w*.87,h*.91);if(design.border==='double')ctx.strokeRect(w*.085,h*.058,w*.83,h*.884);ctx.globalAlpha=1}
 if(face==='front'){
  ctx.font=Math.round(w*.12)+'px Georgia, serif';ctx.fillText('✦',w*.5,h*.20)
  let size=w*.094*design.titleScale/100,lines:string[]=[]
  for(let i=0;i<14;i++){ctx.font='bold '+Math.round(size)+'px '+family;lines=wrap(ctx,design.title||'Sem título',w*.79,6);if(lines.join(' ').length>=(design.title||'Sem título').trim().length*.9&&lines.length*size*1.19<h*.43)break;size*=.9}
  const top=h*.48-((lines.length-1)*size*1.19)/2
  ctx.textAlign=design.align;lines.forEach((line,i)=>ctx.fillText(line,design.align==='left'?w*.1:w*.5,top+i*size*1.19,w*.81));ctx.textAlign='center'
  ctx.font=Math.round(w*.038)+'px '+family;ctx.fillText(design.author||' ',w*.5,h*.82,w*.81)
 }else{
  ctx.font='bold '+Math.round(w*.05)+'px '+family;ctx.fillText(design.title||'Sem título',w*.5,h*.13,w*.81)
  const size=w*.036;ctx.font=Math.round(size)+'px '+family;ctx.textAlign='left';const lines=wrap(ctx,design.summary||'Adicione a sinopse da sua história.',w*.77,18)
  lines.forEach((line,i)=>ctx.fillText(line,w*.115,h*.25+i*size*1.42,w*.77));ctx.textAlign='center'
  ctx.font=Math.round(w*.065)+'px Georgia, serif';ctx.fillText('✦',w*.5,h*.86)
 }
}
async function fileArt(file:File):Promise<Art>{
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>MAX_COVER_BYTES||!file.size)throw Error('Use JPG, PNG ou WebP estáticos de até 12 MB; vídeos e GIFs não são aceitos.')
 const bytes=new Uint8Array(await file.arrayBuffer());validateStaticCoverImage(bytes,file.type);assertStaticImageDimensions(bytes,file.type)
 const url=URL.createObjectURL(file),image=new Image()
 try{
  image.src=url;await image.decode()
  const width=image.naturalWidth,height=image.naturalHeight
  if(!width||!height||width>6000||height>6000||width*height>24000000)throw Error('A imagem excede o limite de dimensões (6000 px por lado e 24 megapixels).')
  const scale=Math.min(1,3600/Math.max(width,height),Math.sqrt(9000000/(width*height)))
  const clean=document.createElement('canvas');clean.width=Math.max(1,Math.round(width*scale));clean.height=Math.max(1,Math.round(height*scale))
  const ctx=clean.getContext('2d');if(!ctx)throw Error('Canvas indisponível.');ctx.drawImage(image,0,0,clean.width,clean.height)
  return {image:clean,width:clean.width,height:clean.height}
 }finally{URL.revokeObjectURL(url);image.src=''}
}

export function CoverStudio({workId}:{workId?:string}){
  const { t } = useUiLocale()

 const [design,setDesign]=useState(DEFAULT),[format,setFormat]=useState(1),[spine,setSpine]=useState(200),[front,setFront]=useState<Art|null>(null),[back,setBack]=useState<Art|null>(null),[angle,setAngle]=useState(0),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[cssDraft,setCssDraft]=useState<string|null>(null)
 const frontCanvas=useRef<HTMLCanvasElement>(null),backCanvas=useRef<HTMLCanvasElement>(null),spineCanvas=useRef<HTMLCanvasElement>(null)
 const tokens=useRef({front:0,back:0}),drag=useRef<{x:number;angle:number}|null>(null)
 const dims=COVER_FORMATS[format],spineW=Math.round(spine*dims.width/1600)
 const set=(key:keyof Design,value:string|boolean)=>setDesign(d=>({...d,[key]:value}))
 useEffect(()=>{
  for(const [ref,face,art] of [[frontCanvas,'front',front],[backCanvas,'back',back],[spineCanvas,'spine',null]] as const){
   const canvas=ref.current;if(!canvas)continue
   const ctx=canvas.getContext('2d');if(ctx)drawCover(ctx,canvas.width,canvas.height,face,design,art)
  }
 },[design,front,back,spineW])
 async function upload(event:ChangeEvent<HTMLInputElement>,side:'front'|'back'){
  const file=event.target.files?.[0];event.target.value='';if(!file)return
  const token=++tokens.current[side];setStatus('Preparando imagem…')
  try{const art=await fileArt(file);if(tokens.current[side]!==token)return;(side==='front'?setFront:setBack)(art);setStatus(art.width<dims.width||art.height<dims.height?'Imagem aplicada. A resolução é abaixo da exportação escolhida; ampliar pode perder nitidez.':'Imagem aplicada. Resolução adequada para a exportação escolhida.')}catch(error){if(tokens.current[side]===token)setStatus(error instanceof Error?error.message:'Não foi possível ler a imagem.')}
 }
 function clear(side:'front'|'back'){tokens.current[side]++;(side==='front'?setFront:setBack)(null);setStatus('Imagem removida.')}
 const canonicalCss=serializeCoverCss({...design,format,spine})
 function applyCss(text:string){try{const parsed=parseCoverCss(text);const {format:nextFormat,spine:nextSpine,...style}=parsed;setFormat(nextFormat);setSpine(nextSpine);setDesign(d=>({...d,...style}));setCssDraft(null);setStatus('CSS validado e aplicado como valores; nenhum código executado.')}catch(error){setStatus(error instanceof Error?error.message:'CSS rejeitado.')}}
 async function importCss(e:ChangeEvent<HTMLInputElement>){const file=e.target.files?.[0];e.target.value='';if(!file)return;if(file.size>8192||!file.name.toLowerCase().endsWith('.css')){setStatus('Use um arquivo .css de até 8 KB.');return}try{const text=await file.text();setCssDraft(text);applyCss(text)}catch{setStatus('Não foi possível ler o CSS.')}}
 function saveCss(){const url=URL.createObjectURL(new Blob([canonicalCss],{type:'text/css'})),a=document.createElement('a');a.href=url;a.download='nova-cover.css';document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),2000)}

 async function download(face:Face|'spread'){
  if(busy)return;setBusy(true);setStatus('Renderizando PNG em alta resolução…')
  let canvas:HTMLCanvasElement|null=null
  try{
   canvas=document.createElement('canvas');canvas.width=face==='spread'?dims.width*2+spineW:face==='spine'?spineW:dims.width;canvas.height=dims.height
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas indisponível neste navegador.')
   if(face==='spread'){
    drawCover(ctx,dims.width,dims.height,'back',design,back);ctx.save();ctx.translate(dims.width,0);drawCover(ctx,spineW,dims.height,'spine',design,null);ctx.restore();ctx.save();ctx.translate(dims.width+spineW,0);drawCover(ctx,dims.width,dims.height,'front',design,front);ctx.restore()
   }else drawCover(ctx,canvas.width,canvas.height,face,design,face==='front'?front:face==='back'?back:null)
   const blob=await new Promise<Blob>((resolve,reject)=>canvas!.toBlob(b=>b?resolve(b):reject(Error('Não foi possível exportar o PNG.')),'image/png'))
   const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='nova-cover-'+face+'-'+canvas.width+'x'+canvas.height+'.png';document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),2000);setStatus('PNG exportado. O arquivo contém sua arte; não foi enviado ao servidor.')
  }catch(error){setStatus(error instanceof Error?error.message:'Falha na exportação.')}finally{if(canvas){canvas.width=1;canvas.height=1}setBusy(false)}
 }
 async function attachFace(face:Face){
  if(!workId||busy)return;setBusy(true);setStatus('Validando a imagem no servidor…');let canvas:HTMLCanvasElement|null=null
  try{
   canvas=document.createElement('canvas');canvas.width=face==='spine'?spine:1600;canvas.height=2400
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas indisponível.')
   drawCover(ctx,canvas.width,canvas.height,face,design,face==='front'?front:face==='back'?back:null)
   let blob=await new Promise<Blob|null>(resolve=>canvas!.toBlob(resolve,'image/webp',.86))
   if(!blob||blob.size>4*1024*1024)blob=await new Promise<Blob|null>(resolve=>canvas!.toBlob(resolve,'image/webp',.62))
   if(!blob||blob.size>4*1024*1024)throw Error('A imagem ficou grande demais para enviar; exporte localmente.')
   const response=await fetch('/api/work-covers/'+encodeURIComponent(workId)+'/'+face,{method:'POST',headers:{'Content-Type':blob.type},body:blob,credentials:'same-origin',cache:'no-store'})
   if(!response.ok)throw Error(response.status===429?'Limite de envios. Aguarde e tente novamente.':response.status===401||response.status===403?'Você não tem autorização para alterar esta obra.':'Não foi possível vincular a imagem. A capa anterior não foi substituída.')
   setStatus('Face vinculada à obra. Ela segue a visibilidade da própria obra.')
  }catch(error){setStatus(error instanceof Error?error.message:'Não foi possível vincular a imagem.')}finally{if(canvas){canvas.width=1;canvas.height=1}setBusy(false)}
 }
 async function removeFace(face:Face){
  if(!workId||busy)return;setBusy(true)
  try{const r=await fetch('/api/work-covers/'+encodeURIComponent(workId)+'/'+face,{method:'DELETE',credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error('Não foi possível retirar a imagem da obra.');setStatus('Face removida da obra; o projeto local permanece aberto.')}catch(error){setStatus(error instanceof Error?error.message:'Falha ao remover.')}finally{setBusy(false)}
 }
 return <div className="nova-cover-studio">
  <header className="nova-appearance-header"><UiLanguageSwitch/><Link href="/write">✦ Archive Nova · Writer</Link><Link className="secondary-button" href="/write">Voltar ao Writer</Link></header>
  <main id="main" className="nova-cover-main">
   <header><p className="eyebrow">NOVA CREATOR STUDIO</p><h1>{t("Crie a capa da sua história.")}</h1><p>{t("Capa, contracapa e lombada combinando. Edite e exporte PNGs sem enviar suas imagens ao servidor.")}</p></header>
   <div className="nova-cover-workspace">
    <section className="nova-cover-design" aria-labelledby="cover-design-heading"><h2 id="cover-design-heading">Projeto da capa</h2>
     <label>Título<input maxLength={160} value={design.title} onChange={e=>set('title',e.target.value)}/></label>
     <label>{t("Autor")}<input maxLength={100} value={design.author} onChange={e=>set('author',e.target.value)}/></label>
     <label>Sinopse da contracapa<textarea maxLength={1200} rows={5} value={design.summary} onChange={e=>set('summary',e.target.value)}/></label>
     <label>Texto da lombada<input maxLength={120} placeholder="Usa o título se estiver vazio" value={design.spine} onChange={e=>set('spine',e.target.value)}/></label>
     <div className="nova-cover-controls"><label>{t("Cor do revestimento")}<input type="color" value={design.color} onChange={e=>set('color',e.target.value)}/></label><label>{t("Cor da tipografia")}<input type="color" value={design.ink} onChange={e=>set('ink',e.target.value)}/></label><label>{t("Fonte")}<select value={design.style} onChange={e=>set('style',e.target.value)}><option value="serif">Serifada literária</option><option value="sans">Sem serifa editorial</option></select></label></div>
     <div className="nova-cover-controls"><label>{t("Cor de destaque")}<input type="color" value={design.accent} onChange={e=>set('accent',e.target.value)}/></label><label>Padrão<select value={design.pattern} onChange={e=>set('pattern',e.target.value)}><option value="solid">Sólido</option><option value="gradient">{t("Gradiente")}</option><option value="rings">{t("Anéis")}</option><option value="diagonal">{t("Linhas")}</option></select></label><label>{t("Moldura")}<select value={design.border} onChange={e=>set('border',e.target.value)}><option value="none">Sem moldura</option><option value="thin">{t("Fina")}</option><option value="double">{t("Dupla")}</option></select></label></div>
     <label>{t("Alinhamento do título")}<select value={design.align} onChange={e=>set('align',e.target.value)}><option value="center">{t("Centralizado")}</option><option value="left">{t("Esquerda")}</option></select></label><label>Escala do título: {design.titleScale}%<input type="range" min={70} max={130} value={design.titleScale} onChange={e=>setDesign(d=>({...d,titleScale:Number(e.target.value)}))}/></label>
     <label>{t("Enquadramento da arte")}<select value={design.fit} onChange={e=>set('fit',e.target.value)}><option value="cover">Preencher — recorte central</option><option value="contain">Mostrar imagem inteira — fundo nas margens</option></select></label>
     <label className="nova-cover-check"><input type="checkbox" checked={design.overlay} onChange={e=>set('overlay',e.target.checked)}/> Sobrepor título e texto na arte importada</label>
     <div className="nova-cover-art"><div><label>{t("Imagem da capa")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>void upload(e,'front')}/></label>{front?<><small>{front.width} × {front.height} px</small><button type="button" className="secondary-button" onClick={()=>clear('front')}>Remover imagem da capa</button></>:null}</div><div><label>{t("Imagem da contracapa")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>void upload(e,'back')}/></label>{back?<><small>{back.width} × {back.height} px</small><button type="button" className="secondary-button" onClick={()=>clear('back')}>Remover imagem da contracapa</button></>:null}</div></div>
     <details className="nova-cover-css"><summary>{t("Modo CSS seguro · medidas e estilo")}</summary><p>Edite somente as propriedades do modelo. Não são permitidos seletores externos, JavaScript, URLs, imports ou código de terceiros. O arquivo CSS é lido como dados; nunca é executado pelo site.</p>
      <label>{t("CSS da capa")}<textarea rows={15} spellCheck={false} value={cssDraft??canonicalCss} onChange={e=>setCssDraft(e.target.value)} maxLength={8192}/></label><div className="nova-cover-actions"><button className="primary-button" type="button" onClick={()=>applyCss(cssDraft??canonicalCss)}>Validar e aplicar CSS</button><button className="secondary-button" type="button" onClick={()=>setCssDraft(null)}>Gerar CSS atual</button><button className="secondary-button" type="button" onClick={saveCss}>{t("Exportar CSS")}</button></div><label>{t("Importar arquivo CSS")}<input type="file" accept=".css,text/css" onChange={e=>void importCss(e)}/></label>
     </details>
    </section>
    <section className="nova-cover-preview-panel"><h2>Prévia 3D</h2><div className="nova-cover-stage" onPointerDown={e=>{if(e.button!==0||!e.isPrimary)return;drag.current={x:e.clientX,angle};e.currentTarget.setPointerCapture(e.pointerId)}} onPointerMove={e=>{if(drag.current)setAngle(((Math.round(drag.current.angle+(e.clientX-drag.current.x)*2)%360)+360)%360)}} onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null} onLostPointerCapture={()=>drag.current=null}>
     <div className="nova-cover-model" style={{'--cover-angle':angle+'deg','--cover-shell':design.color,'--cover-depth':(spine/7)+'px'} as CSSProperties} aria-hidden="true"><canvas ref={frontCanvas} width={640} height={960} className="nova-cover-face front" style={{visibility:Math.cos((angle-17)*Math.PI/180)>=0?'visible':'hidden'}}/><canvas ref={backCanvas} width={640} height={960} className="nova-cover-face back" style={{visibility:Math.cos((angle-17)*Math.PI/180)<0?'visible':'hidden'}}/><canvas ref={spineCanvas} width={Math.round(spineW/dims.width*640)} height={960} className="nova-cover-face spine"/><div className="nova-cover-pages"/><div className="nova-cover-top"/></div></div>
     <label className="nova-cover-rotation">Girar livro: {angle}°<input type="range" min={0} max={360} value={angle} onChange={e=>setAngle(Number(e.target.value))}/></label>
     <div className="nova-cover-actions"><button className="secondary-button" type="button" onClick={()=>setAngle(0)}>Capa</button><button className="secondary-button" type="button" onClick={()=>setAngle(90)}>Lombada</button><button className="secondary-button" type="button" onClick={()=>setAngle(180)}>Contracapa</button></div>
     <h2>{t("Medidas e exportação")}</h2><label>Resolução da capa<select value={format} onChange={e=>setFormat(Number(e.target.value))}>{COVER_FORMATS.map((f,i)=><option key={i} value={i}>{f.width} × {f.height} px{i===1?' — recomendado':''}</option>)}</select></label><label>Largura da lombada: {spineW} px<input type="range" min={80} max={320} step={10} value={spine} onChange={e=>setSpine(Number(e.target.value))}/></label>
     <ul className="nova-cover-measures"><li>{t("Capa e contracapa:")}{' '}<b>{dims.width} × {dims.height} px</b> cada (2:3).</li><li>{t("Lombada:")}{' '}<b>{spineW} × {dims.height} px</b>.</li><li>{t("Arte completa:")}{' '}<b>{dims.width*2+spineW} × {dims.height} px</b>.</li></ul>
     <p className="muted-copy">Use uma imagem de pelo menos a resolução escolhida, com proporção 2:3. Imagens diferentes podem ser recortadas. Para impressão física, confirme sangria e espessura com a gráfica.</p>
     <div className="nova-cover-actions"><button type="button" className="primary-button" disabled={busy} onClick={()=>void download('spread')}>Exportar arte completa</button>{(['front','back','spine'] as const).map(face=><button key={face} type="button" disabled={busy} className="secondary-button" onClick={()=>void download(face)}>PNG {face==='front'?'capa':face==='back'?'contracapa':'lombada'}</button>)}</div>
     {workId?<section className="nova-cover-binding"><h2>Vincular à obra</h2><p>Somente o proprietário pode enviar ou remover. A arte estática é reprocessada no servidor e segue a privacidade da obra.</p>{(['front','back','spine'] as const).map(face=><div className="nova-cover-actions" key={face}><button type="button" className="primary-button" disabled={busy} onClick={()=>void attachFace(face)}>Vincular {face==='front'?'capa':face==='back'?'contracapa':'lombada'}</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>void removeFace(face)}>{t("Remover")}{' '}{face==='front'?'capa':face==='back'?'contracapa':'lombada'} da obra</button></div>)}</section>:null}
     <p className="muted-copy" role="status" aria-live="polite">{status}</p><p className="muted-copy">Use somente imagens próprias ou autorizadas. Esta versão exporta arquivos localmente. Exporte antes de fechar a aba: o projeto não é salvo automaticamente. {workId?'Para alterar uma obra, use os botões de vínculo acima.':'Vincular a capa à obra publicada exige o gerenciamento da própria obra.'}</p>
    </section>
   </div>
  </main>
 </div>
}
