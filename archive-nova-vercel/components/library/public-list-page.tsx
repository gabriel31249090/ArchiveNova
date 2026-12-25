'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { NovaBookShelf } from '@/components/shared/nova-bookshelf'
import { NovaWorkViewPicker, DISCOVERY_SHELVES_ENABLED, type NovaWorkView } from '@/components/shared/nova-work-view-picker'
import {useAuthorizedListPayload} from '@/hooks/use-authorized-list-payload'
import {WorkCoverThumb} from '@/components/shared/work-cover-thumb'
import { NovaHeader } from '@/components/shared/nova-header'
import type { WorkCardData } from '@/lib/types'

type Kind='series'|'collection'|'shelf'
type Payload={
  series?:Record<string,unknown>;collection?:Record<string,unknown>;shelf?:Record<string,unknown>;
  works?:Array<WorkCardData&{series_position?:number}>
}

export function PublicListPage({kind,id}:{kind:Kind;id:string}){
  const supabase=useMemo(()=>createClient(),[])
  const rpc=kind==='series'?'get_series':kind==='collection'?'get_collection':'get_shelf'
  const args=useMemo<Record<string,string>>(()=>({[kind==='series'?'target_series':kind==='collection'?'target_collection':'target_shelf']:id}),[kind,id])
  const {payload,loading,error}=useAuthorizedListPayload<Payload>(supabase,rpc,args,'Esta lista não existe ou não está disponível.')
  const [layout,setLayout]=useState<NovaWorkView>('list')

  if(loading)return <><NovaHeader/><main className="public-list-page"><div className="studio-loading"><span/><h1>Abrindo…</h1></div></main></>
  if(error||!payload)return <><NovaHeader/><main className="public-list-page"><section className="library-empty"><span>☾</span><h1>{error}</h1><Link className="primary-button" href="/explore">Explorar</Link></section></main></>

  const info=(payload.series||payload.collection||payload.shelf||{}) as Record<string,unknown>
  const title=String(info.title||info.name||'Lista')
  const description=String(info.summary||info.description||'')
  const owner=String(info.owner_display_name||info.owner_username||'')
  const ownerUsername=String(info.owner_username||'')
  const works=payload.works||[]

  return <>
    <NovaHeader/>
    <main className="public-list-page">
      <header className="public-list-hero">
        <p className="eyebrow">{kind==='series'?'Série':kind==='collection'?'Coleção':'Estante'}</p>
        <h1>{title}</h1>
        {owner?<p>por <Link href={'/users/'+encodeURIComponent(ownerUsername)}>{owner}</Link></p>:null}
        {description?<div>{description}</div>:null}
        <span>{works.length} {works.length===1?'obra':'obras'}</span>
      </header>
      {DISCOVERY_SHELVES_ENABLED&&works.length?<div className="nova-public-list-view"><NovaWorkViewPicker value={layout} onChange={setLayout} listOnly/></div>:null}
      {DISCOVERY_SHELVES_ENABLED&&layout==='shelf'&&works.length?<NovaBookShelf works={works} title={kind==='series'?'Livros na ordem da série':'Livros desta lista'} alwaysOpen discoveryDetails/>:<section className="public-list-grid">
        {works.map((work,index)=><article key={work.id}>
          <div className="public-list-index">{String((work.series_position||index+1)).padStart(2,'0')}</div>
          <div><p className="eyebrow">{work.fandoms?.[0]||'História'}</p><h2><Link className="nova-list-work-heading" href={'/works/'+work.id}><WorkCoverThumb key={work.id} id={work.id}/><span>{work.title}</span></Link></h2><p>{work.summary||'Sem resumo.'}</p><small>{work.chapter_count} cap. · {work.word_count.toLocaleString('pt-BR')} palavras · {work.kudos_count.toLocaleString('pt-BR')} kudos</small></div>
        </article>)}
      </section>}
    </main>
  </>
}
