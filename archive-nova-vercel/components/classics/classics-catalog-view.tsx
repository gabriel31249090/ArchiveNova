'use client'
import {useMemo,useState} from 'react'
import Link from 'next/link'
import {useUiLocale} from '@/components/shared/ui-locale'
import type {ClassicBook} from '@/lib/classics'

export function ClassicsCatalogView({books}:{books:ClassicBook[]}){
 const {t,locale}=useUiLocale()
 const [query,setQuery]=useState('')
 const normalized=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase()
 const filtered=useMemo(()=>{const q=normalized(query.trim());return q?books.filter(book=>normalized(book.title+' '+book.author_name).includes(q)):books},[books,query])
 const number=(v:number)=>new Intl.NumberFormat(locale,{notation:'compact',maximumFractionDigits:1}).format(v)
 return <main className="classics-page nova-classics-polished">
   <section className="classics-hero nova-aurora-surface">
     <div><p className="eyebrow">ArchiveNova Classics</p><h1>{t('Livros que sobreviveram ao tempo.')}</h1><p>{t('Uma biblioteca curada de obras em domínio público. A autoria original, a fonte digital e a nota de direitos ficam sempre visíveis.')}</p></div>
     <div className="classics-seal"><span aria-hidden="true">✦</span><strong>{t('Domínio público')}</strong><small>{t('fonte verificada')}</small></div>
   </section>
   <section className="classics-catalog-tools" aria-label={t('Catálogo de clássicos')}>
     <div><p className="eyebrow">{t('Coleção')}</p><h2>{t('Explore os clássicos')}</h2><p className="classics-count" role="status">{number(filtered.length)} {t(filtered.length===1?'livro':'livros')}</p></div>
     <div className="classics-search"><label htmlFor="classics-query">{t('Buscar título ou autor')}</label><div><input id="classics-query" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t('Título ou autor')} autoComplete="off"/>{query?<button className="secondary-button" onClick={()=>setQuery('')}>{t('Limpar')}</button>:null}</div></div>
   </section>
   <section className="classics-grid">
     {filtered.map((book,index)=><Link href={'/classics/'+encodeURIComponent(book.slug)} className="classic-card nova-spotlight-card" prefetch={false} key={book.id}>
       <div className="classic-cover" aria-hidden="true" lang={book.language}><span>{String(index+1).padStart(2,'0')}</span><strong>{book.title}</strong><small>{book.author_name}</small></div>
       <div className="classic-card-copy"><p className="eyebrow">{book.original_publication||t('Clássico')}</p><h2>{book.title}</h2><strong className="classic-catalog-author">{book.author_name}</strong><p>{book.summary}</p><footer><span>{number(book.chapter_count)} {t(book.chapter_count===1?'capítulo':'capítulos')}</span><span>{number(book.word_count)} {t('palavras')}</span></footer></div>
     </Link>)}
     {!filtered.length?<div className="studio-empty large"><span aria-hidden="true">✦</span><h2>{t(books.length?'Nenhum clássico encontrado':'A coleção está sendo preparada')}</h2><p>{t(books.length?'Tente outro título ou autor.':'Os primeiros clássicos aparecerão aqui assim que a importação editorial terminar.')}</p></div>:null}
   </section>
 </main>
}
