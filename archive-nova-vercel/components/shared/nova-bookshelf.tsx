'use client'

import Link from 'next/link'
import { useUiLocale } from '@/components/shared/ui-locale'
import {NovaQuietSurprise} from '@/components/shared/nova-quiet-surprise'
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { WorkCardData } from '@/lib/types'
import {createClient} from '@/lib/supabase/client'
import {useNovaShelfOrder} from '@/hooks/use-nova-shelf-order'

type ShelfBook = Pick<WorkCardData,'id'|'title'|'author_username'|'author_display_name'|'word_count'|'chapter_count'> & {last_chapter_id?:string|null;summary?:string;rating?:WorkCardData['rating'];bookmarked?:boolean}
type CoverManifest={faces:Array<'front'|'back'|'spine'>;color?:string}
const COVER_ENABLED=process.env.NEXT_PUBLIC_NOVA_WORK_COVERS==='true'
const KEY='archiveNovaShelfView:v1'
const PAGE_SIZE=12
const ratingLabels:Record<string,string>={GENERAL:'Livre',TEEN:'Teen',MATURE:'Mature',EXPLICIT:'Explicit',NOT_RATED:'Não classificada'}
const ratingBadges:Record<string,string>={GENERAL:'G',TEEN:'T',MATURE:'M',EXPLICIT:'E',NOT_RATED:'?'}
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
function readView(){try{return localStorage.getItem(KEY)!=='list'}catch{return true}}
function bookHref(work:ShelfBook,continueReading:boolean){return '/works/'+encodeURIComponent(work.id)+(continueReading&&work.last_chapter_id?'?chapter='+encodeURIComponent(work.last_chapter_id):'')}
function metadata(work:ShelfBook,locale:string){const words=validCount(work.word_count),chapters=validCount(work.chapter_count);return chapters?new Intl.NumberFormat(locale).format(chapters)+(locale==='en'?' ch.':' cap.'):words?new Intl.NumberFormat(locale).format(words)+(locale==='en'?' words':' palavras'):locale==='en'?'Length not available':'Tamanho não informado'}
function BookModel({work,preview=false,back=false,angle=0,cover,revealed=false}:{work:ShelfBook;preview?:boolean;back?:boolean;angle?:number;cover?:CoverManifest;revealed?:boolean}){
 const depth=bookThickness(work.word_count,work.chapter_count)+18
 const author=work.author_display_name||work.author_username
 const img=(face:'front'|'back'|'spine')=>'/api/work-covers/'+encodeURIComponent(work.id)+'/'+face+'?variant='+(preview?'display':'thumb')
 const has=(face:'front'|'back'|'spine')=>cover?.faces.includes(face)
 return <div className={'nova-shelf-book shelf-tone-'+colorIndex(work.id)+(preview?' nova-shelf-preview-model':'')+(back?' showing-back':'')} style={{'--book-depth':depth+'px','--inspect-angle':angle+'deg',...(cover?.color?{'--spine':cover.color}:{} )} as CSSProperties} aria-hidden={preview?'true':undefined}>
  <div className="nova-shelf-spine">{has('spine')?<img className="nova-shelf-cover-art" src={img('spine')} alt="" loading="lazy" decoding="async" onError={e=>e.currentTarget.hidden=true}/>:null}<span aria-hidden="true">✦</span><strong>{work.title}</strong><span aria-hidden="true">✧</span></div>
  <div className="nova-shelf-pages" aria-hidden="true"/><div className="nova-shelf-top" aria-hidden="true"/><div className="nova-shelf-bottom" aria-hidden="true"/>
  <div className="nova-shelf-cover" aria-hidden="true">{has('front')&&(preview||revealed)?<img className="nova-shelf-cover-art" src={img('front')} alt="" loading="lazy" decoding="async" onError={e=>e.currentTarget.hidden=true}/>:null}<span className="nova-shelf-emblem">✦</span><strong>{work.title}</strong>{author?<small>{author}</small>:null}</div>
  <div className="nova-shelf-back" aria-hidden="true">{has('back')&&preview?<img className="nova-shelf-cover-art" src={img('back')} alt="" loading="lazy" decoding="async" onError={e=>e.currentTarget.hidden=true}/>:null}<span>ARCHIVE NOVA</span><strong>{work.title}</strong><p>{work.summary||'Sem sinopse disponível.'}</p><span>✦</span></div>
 </div>
}

export function NovaBookShelf({works,title='Estante 3D',continueReading=false,orderKey,profileOwner,mascotVisitor=false,mascotContext='shelf',alwaysOpen=false,initialLimit=PAGE_SIZE,discoveryDetails=false,onBookmark,localized=false}:{works:ShelfBook[];title?:string;continueReading?:boolean;orderKey?:string;profileOwner?:string;mascotVisitor?:boolean;mascotContext?:'shelf'|'author-shelf';alwaysOpen?:boolean;initialLimit?:number;discoveryDetails?:boolean;onBookmark?:(id:string)=>void;localized?:boolean}){
 const {locale:uiLocale,t:translate}=useUiLocale();const locale=localized?uiLocale:'pt-BR';const t=(message:Parameters<typeof translate>[0])=>localized?translate(message):message
 const id=useId(),[preferredOpen,setOpen]=useState(true),[limit,setLimit]=useState(initialLimit),[selected,setSelected]=useState<string|null>(null),[angle,setAngle]=useState(0),[editing,setEditing]=useState(false),[settling,setSettling]=useState<string|null>(null),[manifest,setManifest]=useState<Record<string,CoverManifest>>({}),[activated,setActivated]=useState(false),[authEpoch,setAuthEpoch]=useState(0)
 const open=alwaysOpen||preferredOpen
 const shelfOrder=useNovaShelfOrder(orderKey,profileOwner),order=shelfOrder.order
 const dragId=useRef<string|null>(null),touch=useRef(false),previewRef=useRef<HTMLElement>(null),shelfRef=useRef<HTMLElement>(null),inspectDrag=useRef<{x:number;angle:number}|null>(null),authVersion=useRef(0),authScope=useRef<string|null|undefined>(undefined)
 const titles=useMemo(()=>{
   const all=Array.from(new Map(works.filter(w=>Boolean(w.id&&w.title)).map(w=>[w.id,w])).values())
   const rank=new Map(order.map((value,index)=>[value,index]))
   return all.sort((a,b)=>(rank.get(a.id)??Number.MAX_SAFE_INTEGER)-(rank.get(b.id)??Number.MAX_SAFE_INTEGER))
 },[works,order])
 useEffect(()=>{
  if(!COVER_ENABLED||!open||!titles.length){setActivated(false);return}
  if(!shelfRef.current)return
  if(typeof IntersectionObserver==='undefined'){setActivated(true);return}
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setActivated(true);observer.disconnect()}},{rootMargin:'180px 0px'})
  observer.observe(shelfRef.current);return()=>observer.disconnect()
 },[open,titles.length])
 useEffect(()=>{
  if(!COVER_ENABLED||!activated)return
  let sub:{unsubscribe:()=>void}|undefined
  try{sub=createClient().auth.onAuthStateChange((_event,session)=>{
    const next=session?.user.id||null
    if(authScope.current!==undefined&&authScope.current!==next){authVersion.current++;setManifest({});setAuthEpoch(v=>v+1)}
    authScope.current=next
  }).data.subscription}catch{}
  return()=>sub?.unsubscribe()
 },[activated])
 const idKey=COVER_ENABLED&&open&&activated?titles.slice(0,Math.min(60,limit)).map(w=>w.id).filter(id=>/^[0-9a-f-]{36}$/.test(id)).sort().join(','):''
 useEffect(()=>{
  if(!idKey){setManifest({});return}
  let active=true;const generation=authVersion.current
  try{const client=createClient();void client.from('work_cover_assets').select('work_id,face,spine_color').in('work_id',idKey.split(',')).then(({data,error})=>{
   if(!active||generation!==authVersion.current)return;const next:Record<string,CoverManifest>={};if(!error)for(const row of data||[]){if(!['front','back','spine'].includes(row.face))continue;const item=next[row.work_id]||{faces:[]};item.faces.push(row.face);if(/^#[0-9a-f]{6}$/.test(row.spine_color)&&(row.face==='front'||!item.color))item.color=row.spine_color;next[row.work_id]=item}setManifest(next)
  })}catch{setManifest({})}
  return()=>{active=false}
 },[idKey,authEpoch])
 const current=titles.find(w=>w.id===selected)
 const back=angle>=110&&angle<=270
 useEffect(()=>{
  if(alwaysOpen)return
  const sync=()=>setOpen(readView());sync();window.addEventListener('storage',sync);window.addEventListener('archive-nova:shelf-view',sync)
  return()=>{window.removeEventListener('storage',sync);window.removeEventListener('archive-nova:shelf-view',sync)}
 },[alwaysOpen])
 useEffect(()=>{setEditing(false)},[orderKey,profileOwner])
 useEffect(()=>{if(!shelfOrder.editable||['loading','conflict'].includes(shelfOrder.status))setEditing(false)},[shelfOrder.status,shelfOrder.editable])
 useEffect(()=>{if(!settling)return;const timeout=window.setTimeout(()=>setSettling(null),480);return()=>window.clearTimeout(timeout)},[settling])
 function choose(work:ShelfBook){if(selected!==work.id){setSelected(work.id);setAngle(0)}}
 function toggle(){
  const next=!open;setOpen(next);setLimit(initialLimit);setEditing(false)
  try{localStorage.setItem(KEY,next?'shelf':'list');window.dispatchEvent(new Event('archive-nova:shelf-view'))}catch{}
 }
 function saveOrder(from:string,to:string){
  if(!orderKey||!shelfOrder.editable||from===to)return
  const ids=titles.map(w=>w.id),a=ids.indexOf(from),b=ids.indexOf(to)
  if(a<0||b<0)return
  ids.splice(a,1);ids.splice(b,0,from);shelfOrder.change(ids);setSettling(from)
 }
 if(!titles.length)return null
 return <section ref={shelfRef} className="nova-bookshelf" aria-labelledby={id+'-title'} data-library-polish={localized||undefined}>
  <header><div><p className="eyebrow">{t("BIBLIOTECA ASTRAL")}</p><h3 id={id+'-title'}>{title}</h3><p>{t("Selecione uma lombada para retirar o livro da estante. Clique para abrir a obra.")}</p></div>{!alwaysOpen?<button type="button" className="secondary-button nova-shelf-toggle" aria-expanded={open} aria-controls={id+'-books'} onClick={toggle}>{open?t("Ocultar estante"):t("Mostrar estante 3D")}</button>:null}</header>
  <div id={id+'-books'} hidden={!open}>
    {open?<>{orderKey&&shelfOrder.editable?<div className="nova-shelf-organize"><button className="secondary-button" type="button" aria-pressed={editing} disabled={['loading','saving','conflict'].includes(shelfOrder.status)} onClick={()=>{if(editing){setEditing(false);void shelfOrder.sync()}else setEditing(true)}}>{editing?t("Concluir organização"):t("Organizar estante")}</button>{editing?<p>Arraste os livros ou use as setas. {shelfOrder.enabled?(orderKey.startsWith('profile:')?'Ao concluir, a ordem das obras públicas fica visível no seu perfil.':'Ao concluir, a ordem fica privada e sincronizada na sua conta.'):'Ordem privada neste navegador; não muda a ordem pública.'}</p>:null}{shelfOrder.enabled?<div className="nova-shelf-sync-status" data-status={shelfOrder.status} role="status" aria-live="polite">{shelfOrder.status==='loading'?'Carregando ordem…':shelfOrder.status==='saving'?'Sincronizando…':shelfOrder.status==='dirty'?'Ordem local ainda não sincronizada.':shelfOrder.status==='unavailable'?'Ordem local: sincronização indisponível.':shelfOrder.status==='conflict'?'Outra sessão alterou a estante. Sua ordem local foi preservada.':shelfOrder.status==='ready'?'Ordem sincronizada.':null}</div>:null}{shelfOrder.enabled&&['dirty','unavailable'].includes(shelfOrder.status)&&!editing?<button className="secondary-button" type="button" onClick={shelfOrder.retry}>Sincronizar ordem</button>:null}{shelfOrder.enabled&&shelfOrder.status==='conflict'?<><button className="secondary-button" type="button" onClick={shelfOrder.useRemote}>Recarregar ordem sincronizada</button><button className="secondary-button" type="button" onClick={shelfOrder.keepLocal}>Manter minha ordem local</button></>:null}</div>:null}
    <div className="nova-physical-shelf-layout">
    <ul className="nova-bookshelf-grid" data-organizing={editing}>
     {titles.slice(0,limit).map((work,index)=>{
      const depth=bookThickness(work.word_count,work.chapter_count),width=depth+18
      const href=bookHref(work,continueReading)
      return <li key={work.id} className={'nova-shelf-slot'+(selected===work.id?' selected':'')+(settling===work.id?' settling':'')} style={{'--spine-width':width+'px'} as CSSProperties} draggable={editing}
        onDragStart={event=>{if(!editing)return;dragId.current=work.id;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain','nova-shelf-book')}}
        onDragEnd={()=>{dragId.current=null}}
        onDragOver={event=>{if(editing&&dragId.current){event.preventDefault();event.dataTransfer.dropEffect='move'}}}
        onDrop={event=>{if(editing&&dragId.current){event.preventDefault();saveOrder(dragId.current,work.id);dragId.current=null}}}>
       <Link href={href} className="nova-shelf-link" aria-label={localized?work.title:undefined} data-book-depth={depth}
         onPointerEnter={event=>{if(event.pointerType==='mouse')choose(work)}} onFocus={()=>choose(work)}
         onPointerDown={event=>{touch.current=event.pointerType==='touch'}}
         onClick={event=>{if(editing||touch.current&&event.detail>0){event.preventDefault();choose(work);if(touch.current&&!editing)window.requestAnimationFrame(()=>previewRef.current?.scrollIntoView({block:'nearest',behavior:'instant'}))}touch.current=false}}>
        <BookModel work={work} cover={manifest[work.id]} revealed={selected===work.id}/>
        <span className="nova-shelf-label"><small>{discoveryDetails?<span title={ratingLabels[work.rating||'']||'Não classificada'}>{ratingBadges[work.rating||'']||'?'} · <span className="nova-shelf-screen-reader">{ratingLabels[work.rating||'']||'Não classificada'} · </span></span>:null}{metadata(work,locale)}</small></span>
       </Link>
       {editing?<div className="nova-shelf-reorder"><button type="button" aria-label={(locale==='en'?'Move ':'Mover ')+work.title+(locale==='en'?' backward':' para trás')} disabled={index===0} onClick={()=>saveOrder(work.id,titles[index-1].id)}>←</button><button type="button" aria-label={(locale==='en'?'Move ':'Mover ')+work.title+(locale==='en'?' forward':' para frente')} disabled={index===titles.length-1} onClick={()=>saveOrder(work.id,titles[index+1].id)}>→</button></div>:null}
      </li>
     })}
    </ul>
    <aside ref={previewRef} className="nova-shelf-preview" aria-label={t("Prévia do livro selecionado")}>
     {current?<><div className="nova-shelf-preview-stand" data-inspect-angle={angle} onPointerDown={event=>{if(event.button!==0||!event.isPrimary)return;inspectDrag.current={x:event.clientX,angle};event.currentTarget.setPointerCapture(event.pointerId)}} onPointerMove={event=>{if(!inspectDrag.current)return;setAngle(((Math.round(inspectDrag.current.angle+(event.clientX-inspectDrag.current.x)*2)%360)+360)%360)}} onPointerUp={()=>{inspectDrag.current=null}} onPointerCancel={()=>{inspectDrag.current=null}} onLostPointerCapture={()=>{inspectDrag.current=null}}><BookModel key={current.id} work={current} preview back={back} angle={angle} cover={manifest[current.id]}/></div>
     <label className="nova-inspect-range"><span>{t("Girar livro em 360°")} <b>{angle}°</b></span><input type="range" min={0} max={360} step={1} value={angle} onChange={e=>setAngle(Number(e.target.value))} aria-label={t("Girar livro em 360 graus")}/></label><strong className="nova-shelf-preview-title">{current.title}</strong><small>{metadata(current,locale)}{discoveryDetails?' · '+(ratingLabels[current.rating||'']||'Não classificada'):null}</small>{discoveryDetails&&current.author_username?<small>por <Link href={'/users/'+encodeURIComponent(current.author_username)}>{current.author_display_name||current.author_username}</Link></small>:null}<div className="nova-shelf-preview-actions"><button className="secondary-button" type="button" onClick={()=>setAngle(back?0:180)}>{back?t("Mostrar capa"):t("Ver contracapa")}</button><Link className="primary-button" href={bookHref(current,continueReading)}>{t("Abrir obra")}</Link>{onBookmark?<button type="button" className="secondary-button nova-shelf-bookmark" aria-pressed={Boolean(current.bookmarked)} aria-label={current.bookmarked?'Remover bookmark':'Adicionar bookmark'} onClick={()=>onBookmark(current.id)}>{current.bookmarked?'Remover bookmark':'Salvar na biblioteca'}</button>:null}</div>{back?<p className="nova-shelf-synopsis">{current.summary||'Sem sinopse disponível.'}</p>:null}</>:<><div className="nova-shelf-placeholder" aria-hidden="true"><span className="nova-shelf-placeholder-star">✧</span>{mascotVisitor?<NovaQuietSurprise location={mascotContext} paused={editing}/>:null}</div><strong>{t("Retire um livro")}</strong><p>{t("Passe o mouse ou toque numa lombada para ver a capa. A obra abre ao clicar no livro ou no botão.")}</p></>}
    </aside></div>
    <p className="nova-shelf-count">{Math.min(limit,titles.length)} {t("de")} {titles.length} {t("obras nesta estante.")}</p>{limit<titles.length?<button className="secondary-button" type="button" onClick={()=>setLimit(v=>v+PAGE_SIZE)}>{t("Ver mais livros")}</button>:null}</>:null}
  </div>
 </section>
}
