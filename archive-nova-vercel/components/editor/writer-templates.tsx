'use client'
import {useState} from 'react'
import {useUiLocale} from '@/components/shared/ui-locale'
import {useModalFocus} from '@/lib/use-modal-focus'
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
const EN_MODELS=[
 {id:'chapter',title:'Chapter opening',description:'Start with a heading and room for the first scene.',preview:['Chapter title','[Scene opening]','[Development]'],html:'<h1>Chapter title</h1><p>[Scene opening]</p><p>[Development]</p>'},
 {id:'scene',title:'Narrative scene',description:'Organize the setting, goal and consequence.',preview:['Scene title','[Place and time]','[Conflict / action]','[Consequence]'],html:'<h2>Scene title</h2><p>[Place and time]</p><p>[Conflict / action]</p><p>[Consequence]</p>'},
 {id:'dialogue',title:'Dialogue',description:'Prose dialogue with room for reactions.',preview:['— [Character speaks]','[Reaction or gesture]','— [Reply]'],html:'<p>— [Character speaks]</p><p>[Reaction or gesture]</p><p>— [Reply]</p>'},
 {id:'letter',title:'Letter or diary',description:'For first-person accounts, correspondence and records.',preview:['[Date and place]','[Greeting]','[Message]','[Farewell]'],html:'<p><em>[Date and place]</em></p><p>[Greeting]</p><p>[Message]</p><p>[Farewell]</p>'},
 {id:'script',title:'Scene script',description:'Organize action and dialogue in separate blocks.',preview:['SCENE — [Place / time]','ACTION · [Description]','CHARACTER','[Dialogue]'],html:'<h2>SCENE — [Place / time]</h2><p><strong>ACTION</strong> · [Description]</p><p><strong>CHARACTER</strong></p><p>[Dialogue]</p>'},
 {id:'transition',title:'Scene transition',description:'Separate events without starting a new chapter.',preview:['────────','[New scene]'],html:'<hr><p>[New scene]</p>'},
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
 const {locale}=useUiLocale(),tr=(pt:string,en:string)=>locale==='en'?en:pt
 const models=locale==='en'?EN_MODELS:MODELS
 const [open,setOpen]=useState(false),[selected,setSelected]=useState<string>('scene')
 const model=models.find(item=>item.id===selected)||models[1]
 function close(){setOpen(false)}
 const dialog=useModalFocus<HTMLElement>(open,close)
 return <>
  <button type="button" className="writer-tool-button writer-template-trigger" aria-label={tr("Modelos de escrita","Writing templates")} aria-haspopup="dialog" aria-expanded={open} disabled={!editor.isEditable} onClick={event=>{event.currentTarget.focus({preventScroll:true});setOpen(true)}}>▤ <span>{tr("Modelos","Templates")}</span></button>
  {open&&typeof document!=='undefined'?createPortal(<div className="writer-template-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}>
   <section className="writer-template-dialog" role="dialog" aria-modal="true" aria-labelledby="writer-template-title" ref={dialog} tabIndex={-1}>
    <header><div><p>WRITER PRO</p><h2 id="writer-template-title" tabIndex={-1} data-modal-initial>{tr("Modelos de escrita","Writing templates")}</h2></div><button aria-label={tr("Fechar modelos","Close templates")} type="button" onClick={close}>×</button></header>
    <p className="writer-template-help">{tr("Escolha uma estrutura pronta. Ela será inserida depois do bloco atual, sem apagar o que você escreveu.","Choose a ready-made structure. It will be inserted after the current block without deleting your writing.")}</p>
    <div className="writer-template-layout"><div className="writer-template-options" role="group" aria-label={tr("Tipos de modelo","Template types")}>{models.map(item=><button key={item.id} type="button" aria-pressed={selected===item.id} onClick={()=>setSelected(item.id)}><strong>{item.title}</strong><small>{item.description}</small></button>)}</div>
      <article className="writer-template-paper" aria-label={tr("Prévia do modelo","Template preview")}><span>{tr("PRÉVIA","PREVIEW")}</span>{model.preview.map((line,i)=><p key={i}>{line}</p>)}</article></div>
    <footer><button type="button" onClick={close}>{tr("Cancelar","Cancel")}</button><button className="writer-template-apply" type="button" onClick={()=>{if(insertWriterBlocks(editor,model.html)){setOpen(false);requestAnimationFrame(()=>{if(!editor.isDestroyed)editor.commands.focus()})}}}>{tr("Inserir modelo","Insert template")}</button></footer>
   </section></div>,document.body):null}
 </>
}
