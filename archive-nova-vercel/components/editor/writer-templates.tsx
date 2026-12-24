'use client'
import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import type {Editor} from '@tiptap/core'

const MODELS=[
 {id:'chapter',title:'Abertura de capítulo',description:'Comece com um título e espaço para a primeira cena.',preview:['Título do capítulo','[Abertura da cena]','[Desenvolvimento]'],html:'<h1>Título do capítulo</h1><p>[Abertura da cena]</p><p>[Desenvolvimento]</p>'},
 {id:'scene',title:'Cena narrativa',description:'Estruture ambiente, objetivo e consequência.',preview:['Título da cena','[Local e momento]','[Conflito / ação]','[Consequência]'],html:'<h2>Título da cena</h2><p>[Local e momento]</p><p>[Conflito / ação]</p><p>[Consequência]</p>'},
 {id:'dialogue',title:'Diálogo',description:'Um diálogo em formato de prosa, com espaço para reações.',preview:['— [Fala do personagem]','[Reação ou gesto]','— [Resposta]'],html:'<p>— [Fala do personagem]</p><p>[Reação ou gesto]</p><p>— [Resposta]</p>'},
 {id:'letter',title:'Carta ou diário',description:'Para relatos na primeira pessoa, correspondências e registros.',preview:['[Data e local]','[Saudação]','[Mensagem]','[Despedida]'],html:'<p><em>[Data e local]</em></p><p>[Saudação]</p><p>[Mensagem]</p><p>[Despedida]</p>'},
 {id:'script',title:'Roteiro de cena',description:'Organize a ação e as falas em blocos próprios.',preview:['CENA — [Local / momento]','AÇÃO · [Descrição]','PERSONAGEM','[Fala]'],html:'<h2>CENA — [Local / momento]</h2><p><strong>AÇÃO</strong> · [Descrição]</p><p><strong>PERSONAGEM</strong></p><p>[Fala]</p>'},
 {id:'transition',title:'Transição de cena',description:'Separe acontecimentos sem criar um capítulo novo.',preview:['────────','[Nova cena]'],html:'<hr><p>[Nova cena]</p>'},
] as const
function escapeText(value:string){return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}
export function snippetHtml(value:string){return value.slice(0,12000).replace(/\r\n?/g,'\n').split(/\n{2,}/).map(p=>'<p>'+escapeText(p).replaceAll('\n','<br>')+'</p>').join('')}
/** Insert after the current top-level block, never replace the user's selection. */
export function insertWriterBlocks(editor:Editor|null,html:string){
 if(!editor||editor.isDestroyed||!editor.isEditable||!html)return false
 const {selection,doc}=editor.state,at=selection.$to.depth>0?selection.$to.after(1):selection.to
 return editor.chain().focus().insertContentAt(Math.min(doc.content.size,at),html,{updateSelection:true}).run()
}
export function WriterTemplates({editor}:{editor:Editor}){
 const [open,setOpen]=useState(false),[selected,setSelected]=useState<string>('scene')
 const trigger=useRef<HTMLButtonElement>(null),dialog=useRef<HTMLElement>(null)
 const model=MODELS.find(item=>item.id===selected)||MODELS[1]
 function close(){setOpen(false);queueMicrotask(()=>trigger.current?.focus())}
 useEffect(()=>{
  if(!open)return
  const frame=requestAnimationFrame(()=>dialog.current?.querySelector<HTMLButtonElement>('button')?.focus())
  return()=>cancelAnimationFrame(frame)
 },[open])
 return <>
  <button ref={trigger} type="button" className="writer-tool-button writer-template-trigger" aria-label="Modelos de escrita" aria-haspopup="dialog" aria-expanded={open} disabled={!editor.isEditable} onClick={()=>setOpen(true)}>▤ <span>Modelos</span></button>
  {open&&typeof document!=='undefined'?createPortal(<div className="writer-template-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}>
   <section className="writer-template-dialog" role="dialog" aria-modal="true" aria-labelledby="writer-template-title" ref={dialog} onKeyDown={e=>{
    if(e.key==='Escape'){e.preventDefault();close()}
    if(e.key==='Tab'){
     const items=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled])')||[])
     const first=items[0],last=items.at(-1)
     if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}
     else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
    }
   }}>
    <header><div><p>WRITER PRO</p><h2 id="writer-template-title">Modelos de escrita</h2></div><button aria-label="Fechar modelos" type="button" onClick={close}>×</button></header>
    <p className="writer-template-help">Escolha uma estrutura pronta. Ela será inserida depois do bloco atual, sem apagar o que você escreveu.</p>
    <div className="writer-template-layout"><div className="writer-template-options" role="group" aria-label="Tipos de modelo">{MODELS.map(item=><button key={item.id} type="button" aria-pressed={selected===item.id} onClick={()=>setSelected(item.id)}><strong>{item.title}</strong><small>{item.description}</small></button>)}</div>
      <article className="writer-template-paper" aria-label="Prévia do modelo"><span>PRÉVIA</span>{model.preview.map((line,i)=><p key={i}>{line}</p>)}</article></div>
    <footer><button type="button" onClick={close}>Cancelar</button><button className="writer-template-apply" type="button" onClick={()=>{if(insertWriterBlocks(editor,model.html))setOpen(false)}}>Inserir modelo</button></footer>
   </section></div>,document.body):null}
 </>
}
