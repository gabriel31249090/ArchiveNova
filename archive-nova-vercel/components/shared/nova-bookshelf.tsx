'use client'

import Link from 'next/link'
import { useEffect, useId, useMemo, useState, type CSSProperties } from 'react'
import type { WorkCardData } from '@/lib/types'

type ShelfBook = Pick<WorkCardData,'id'|'title'|'author_username'|'author_display_name'|'word_count'|'chapter_count'> & {last_chapter_id?:string|null}
const KEY='archiveNovaShelfView:v1'
const PAGE_SIZE=12
const format=new Intl.NumberFormat('pt-BR')
const validCount=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>0?Math.floor(value):0
export function bookThickness(words:unknown,chapters:unknown){
 const w=validCount(words),c=validCount(chapters)
 return Math.min(28,Math.max(7,Math.round(7+(w?Math.log2(1+w/1600)*3:Math.log2(1+c)*3))))
}
function colorIndex(id:string){
 let hash=0
 for(const char of id)hash=(hash*31+char.charCodeAt(0))|0
 return Math.abs(hash)%5
}
function readView(){
 try{return localStorage.getItem(KEY)!=='list'}catch{return true}
}
export function NovaBookShelf({works,title='Estante 3D',continueReading=false}:{works:ShelfBook[];title?:string;continueReading?:boolean}){
 const id=useId(),[open,setOpen]=useState(true),[limit,setLimit]=useState(PAGE_SIZE)
 const titles=useMemo(()=>Array.from(new Map(works.filter(w=>Boolean(w.id&&w.title)).map(w=>[w.id,w])).values()),[works])
 useEffect(()=>{
  const sync=()=>setOpen(readView());sync();window.addEventListener('storage',sync);window.addEventListener('archive-nova:shelf-view',sync)
  return()=>{window.removeEventListener('storage',sync);window.removeEventListener('archive-nova:shelf-view',sync)}
 },[])
 function toggle(){
  const next=!open;setOpen(next);setLimit(PAGE_SIZE)
  try{localStorage.setItem(KEY,next?'shelf':'list');window.dispatchEvent(new Event('archive-nova:shelf-view'))}catch{}
 }
 if(!titles.length)return null
 return <section className="nova-bookshelf" aria-labelledby={id+'-title'}>
  <header><div><p className="eyebrow">BIBLIOTECA ASTRAL</p><h3 id={id+'-title'}>{title}</h3><p>Explore os livros pela capa tipográfica. A espessura acompanha o tamanho informado da obra.</p></div><button type="button" className="secondary-button nova-shelf-toggle" aria-expanded={open} aria-controls={id+'-books'} onClick={toggle}>{open?'Ocultar estante':'Mostrar estante 3D'}</button></header>
  <div id={id+'-books'} hidden={!open}>
    {open?<><ul className="nova-bookshelf-grid">
     {titles.slice(0,limit).map(work=>{
      const words=validCount(work.word_count),chapters=validCount(work.chapter_count),depth=bookThickness(words,chapters)
      const href='/works/'+encodeURIComponent(work.id)+(continueReading&&work.last_chapter_id?'?chapter='+encodeURIComponent(work.last_chapter_id):'')
      const author=work.author_display_name||work.author_username
      return <li key={work.id} className="nova-shelf-slot"><Link href={href} className="nova-shelf-link" data-book-depth={depth}>
        <div className={'nova-shelf-book shelf-tone-'+colorIndex(work.id)} style={{'--book-depth':depth+'px'} as CSSProperties} aria-hidden="true">
          <div className="nova-shelf-pages"/><div className="nova-shelf-cover"><span className="nova-shelf-emblem">✦</span><strong>{work.title}</strong>{author?<small>{author}</small>:null}</div>
        </div>
        <div className="nova-shelf-label"><strong>{work.title}</strong><small>{chapters?format.format(chapters)+' cap.':words?format.format(words)+' palavras':'Tamanho não informado'}</small></div>
      </Link></li>
     })}
    </ul><p className="nova-shelf-count">{Math.min(limit,titles.length)} de {titles.length} obras nesta estante.</p>{limit<titles.length?<button className="secondary-button" type="button" onClick={()=>setLimit(v=>v+PAGE_SIZE)}>Ver mais livros</button>:null}</>:null}
  </div>
 </section>
}
