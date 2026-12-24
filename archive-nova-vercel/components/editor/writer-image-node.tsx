'use client'

import {Node,mergeAttributes} from '@tiptap/core'
import {NodeViewWrapper,ReactNodeViewRenderer,type NodeViewProps} from '@tiptap/react'
import {safeWriterImageSrc,writerImageWidth,writerImageLayout,writerImageAlt,writerImageCaption,WRITER_IMAGE_LAYOUTS} from '@/lib/writer-image'

const labels={left:'Esquerda',center:'Centro',right:'Direita','wrap-left':'Texto à direita','wrap-right':'Texto à esquerda'} as const

function WriterImageView({node,selected,updateAttributes,deleteNode,editor,getPos}:NodeViewProps){
 const src=safeWriterImageSrc(node.attrs.src),width=writerImageWidth(node.attrs.width),layout=writerImageLayout(node.attrs.layout)
 const move=(direction:-1|1)=>{
   const pos=getPos()
   if(typeof pos!=='number')return
   const state=editor.state,here=state.doc.resolve(pos),index=here.index(),parent=here.parent
   if(direction===-1&&index===0||direction===1&&index+1>=parent.childCount)return
   const neighbor=parent.child(index+direction)
   const destination=direction===-1?pos-neighbor.nodeSize:pos+neighbor.nodeSize
   editor.view.dispatch(state.tr.delete(pos,pos+node.nodeSize).insert(destination,node))
   editor.commands.setNodeSelection(destination)
 }
 return <NodeViewWrapper as="figure" className={`an-writer-image ${selected?'is-selected':''}`} data-writer-image="true" data-layout={layout} data-width={width} style={{width:`${width}%`}}>
  {src?<img src={src} alt={writerImageAlt(node.attrs.alt)} draggable={false} loading="lazy" decoding="async"/>:<span className="writer-image-missing">Imagem indisponível</span>}
  {node.attrs.caption?<figcaption>{writerImageCaption(node.attrs.caption)}</figcaption>:null}
  {selected&&editor.isEditable?<div className="writer-image-controls" contentEditable={false} role="group" aria-label="Opções da imagem">
   <div className="writer-image-controls-head"><span data-drag-handle draggable="true" title="Arraste a imagem" aria-hidden="true">⠿</span><strong>Imagem</strong><button type="button" onClick={deleteNode} aria-label="Remover imagem">Remover</button></div>
   <label>Largura: {width}%<input type="range" min="20" max="100" step="5" value={width} onChange={e=>updateAttributes({width:writerImageWidth(Number(e.target.value))})}/></label>
   <label>Posição<select value={layout} onChange={e=>updateAttributes({layout:writerImageLayout(e.target.value)})}>{WRITER_IMAGE_LAYOUTS.map(value=><option key={value} value={value}>{labels[value]}</option>)}</select></label>
   <label>Descrição acessível<input value={writerImageAlt(node.attrs.alt)} maxLength={300} onChange={e=>updateAttributes({alt:e.target.value})} placeholder="Descreva a imagem"/></label>
   <label>Legenda<input value={writerImageCaption(node.attrs.caption)} maxLength={500} onChange={e=>updateAttributes({caption:e.target.value})} placeholder="Opcional"/></label>
   <div className="writer-image-order"><button type="button" onClick={()=>move(-1)}>↑ Subir</button><button type="button" onClick={()=>move(1)}>↓ Descer</button></div>
  </div>:null}
 </NodeViewWrapper>
}

export const WriterImage=Node.create({
 name:'writerImage',group:'block',atom:true,selectable:true,draggable:true,
 addAttributes(){return{
   src:{default:null,rendered:false},alt:{default:'',rendered:false},caption:{default:'',rendered:false},width:{default:70,rendered:false},layout:{default:'center',rendered:false},
 }},
 parseHTML(){return[{tag:'figure[data-writer-image="true"]',getAttrs:element=>{
   const img=element.querySelector('img'),src=safeWriterImageSrc(img?.getAttribute('src'))
   if(!src)return false
   return{src,alt:writerImageAlt(img?.getAttribute('alt')),caption:writerImageCaption(element.querySelector('figcaption')?.textContent),width:writerImageWidth(element.getAttribute('data-width')),layout:writerImageLayout(element.getAttribute('data-layout'))}
 }}]},
 renderHTML({node}){
   const src=safeWriterImageSrc(node.attrs.src),width=writerImageWidth(node.attrs.width)
   if(!src)return ['p',{},'Imagem indisponível']
   const children:any[]=[['img',{src,alt:writerImageAlt(node.attrs.alt),loading:'lazy',decoding:'async'}]]
   if(node.attrs.caption)children.push(['figcaption',{},writerImageCaption(node.attrs.caption)])
   return ['figure',mergeAttributes({class:'an-writer-image','data-writer-image':'true','data-width':width,'data-layout':writerImageLayout(node.attrs.layout),style:`width:${width}%`}),...children]
 },
 addNodeView(){return ReactNodeViewRenderer(WriterImageView)},
})
