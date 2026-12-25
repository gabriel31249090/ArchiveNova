'use client'

import { useUiLocale } from '@/components/shared/ui-locale'
import type {CloudDraftChapter} from '@/lib/cloud-drafts'
import {manuscriptHeadings,type HeadingTarget} from '@/lib/writer-navigation'
import {stageLabel} from '@/lib/writer-experience'
const chapterName=(ch:CloudDraftChapter)=>ch.title||'Capítulo '+ch.position
export function WriterChapterBoard({chapters,busy,reorder,edit,open}:{chapters:CloudDraftChapter[];busy:boolean;reorder:(from:string,to:string)=>void;edit:(id:string)=>void;open:(id:string)=>void}){
  const { t, translateKnownMessage, locale } = useUiLocale()

 return <div className="writer-chapter-board" aria-label={t("Quadro de capítulos")}>{chapters.map((ch,index)=>{
  const title=chapterName(ch),target=Number(ch.target_words||0),words=Number(ch.word_count||0),pct=target?Math.min(100,Math.round(words/target*100)):0
  return <article key={ch.id} className="writer-chapter-card" data-chapter-id={ch.id} data-stage={ch.stage||'DRAFT'} draggable={!busy}
   onDragStart={e=>e.dataTransfer.setData('text/chapter-id',ch.id)} onDragOver={e=>{if(!busy)e.preventDefault()}}
   onDrop={e=>{e.preventDefault();if(!busy)reorder(e.dataTransfer.getData('text/chapter-id'),ch.id)}}>
   <header><span>CAP. {String(index+1).padStart(2,'0')}</span><b>{stageLabel(ch.stage||'DRAFT')}</b></header>
   <h3>{title}</h3><p className="writer-board-synopsis">{ch.synopsis||'Ainda sem sinopse. Adicione a ideia principal.'}</p>
   {ch.pov?<small>POV · {ch.pov}</small>:null}
   <p className="writer-board-count">{words.toLocaleString('pt-BR')} palavras{target?' / '+target.toLocaleString('pt-BR'):''}</p>
   {target>0?<div className="writer-board-progress" role="progressbar" aria-label={'Meta de '+title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><span style={{width:pct+'%'}}/></div>:null}
   <footer><button type="button" disabled={busy||index===0} aria-label={'Subir '+title} onClick={()=>reorder(ch.id,chapters[index-1].id)}>↑</button><button type="button" disabled={busy||index===chapters.length-1} aria-label={'Descer '+title} onClick={()=>reorder(ch.id,chapters[index+1].id)}>↓</button><button type="button" disabled={busy} aria-label={'Editar '+title} onClick={()=>edit(ch.id)}>{t("Editar")}</button><button type="button" disabled={busy} aria-label={'Abrir '+title} onClick={()=>open(ch.id)}>Abrir</button></footer>
  </article>
 })}{!chapters.length?<p className="writer-xp-help">{t("Nenhum capítulo criado.")}</p>:null}</div>
}
export function WriterChapterOutline({chapters,open,openHeading}:{chapters:CloudDraftChapter[];open:(id:string)=>void;openHeading:(id:string,target:HeadingTarget)=>void}){
  const { t, translateKnownMessage, locale } = useUiLocale()

 return <ol className="writer-chapter-outline" aria-label={t("Sumário por títulos")}>{chapters.map(ch=>{
   const headings=manuscriptHeadings(ch.content_html)
   return <li key={ch.id}><button type="button" onClick={()=>open(ch.id)}><strong>{ch.position}. {chapterName(ch)}</strong><span>{t("Abrir →")}</span></button>{headings.length?<ul>{headings.map((heading,i)=><li key={i} data-level={heading.level}><button type="button" className="writer-heading-link" aria-label={'Ir para '+heading.text+' ('+heading.occurrence+')'} onClick={()=>openHeading(ch.id,heading)}>{heading.text}</button></li>)}</ul>:<p>{t("Sem títulos internos.")}</p>}</li>
 })}</ol>
}
