'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { reportClientIssue } from '@/lib/client-diagnostic'

import {useVisibleFandoms} from '@/hooks/use-visible-fandoms'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient, getVerifiedBrowserUser } from '@/lib/supabase/client'
import { WorkspaceShell } from '@/components/shared/workspace-shell'
import { NovaBookShelf } from '@/components/shared/nova-bookshelf'
import { NovaWorkViewPicker, DISCOVERY_SHELVES_ENABLED, type NovaWorkView } from '@/components/shared/nova-work-view-picker'
import { WorkCard } from '@/components/work-card'
import { NovaIcon } from '@/components/ui/nova-icon'
import { normalizeWorkCard } from '@/lib/work-normalize'
import { fullNumber } from '@/lib/format'
import { useFeatureFlags } from '@/hooks/use-feature-flags'
import type { SortMode, WorkCardData, WorkFilters } from '@/lib/types'

const PAGE_SIZE=18
const EMPTY_FILTERS:WorkFilters={fandom:'',rating:'',status:'',minWords:'',includeTag:'',excludeTag:'',hideExplicit:false}

type SuggestionPayload={
  works?:Array<{id:string;title:string;author_username:string;author_display_name:string;fandoms:string[]}>
  authors?:Array<{id:string;username:string;display_name:string;avatar_url?:string|null;followers:number}>
  fandoms?:Array<{id:string;name:string;slug:string;work_count:number}>
  tags?:Array<{id:string;name:string;slug:string;type:string;work_count:number}>
}
type SavedSearch={id:string;name:string;query:string;filters:Record<string,unknown>;updated_at:string}

function urlSort(value:string|null):SortMode{return value==='hot'||value==='long'?value:'recent'}

export function ExploreV47(){
  const { t, locale, translateKnownMessage } = useUiLocale()
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const searchRef=useRef<HTMLInputElement>(null)
  const searchBoxRef=useRef<HTMLDivElement>(null)
  const suggestionsWanted=useRef(false)
  const searchRequest=useRef<AbortController|null>(null)
  const suggestionRequest=useRef<AbortController|null>(null)
  const viewerRef=useRef<string|null>(null)
  const viewerEpoch=useRef(0)
  const [viewerId,setViewerId]=useState<string|null>(null)
  const [authReady,setAuthReady]=useState(false)
  const [urlReady,setUrlReady]=useState(false)
  const [query,setQuery]=useState('')
  const [debouncedQuery,setDebouncedQuery]=useState('')
  const [filters,setFilters]=useState<WorkFilters>(EMPTY_FILTERS)
  const [sortMode,setSortMode]=useState<SortMode>('recent')
  const [layout,setLayout]=useState<NovaWorkView>('grid')
  const [page,setPage]=useState(0)
  const [results,setResults]=useState<WorkCardData[]>([])
  const [total,setTotal]=useState(0)
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [filtersOpen,setFiltersOpen]=useState(true)
  const {fandoms}=useVisibleFandoms(supabase,30)
  const [suggestions,setSuggestions]=useState<SuggestionPayload>({})
  const [suggestionsOpen,setSuggestionsOpen]=useState(false)
  const [saved,setSaved]=useState<SavedSearch[]>([])
  const [authenticated,setAuthenticated]=useState(false)
  const { flags }=useFeatureFlags()
  const discoveryV2=flags.discovery_v2!==false
  const savedSearchesEnabled=flags.saved_searches!==false

  useEffect(()=>{
    if(window.matchMedia('(max-width:800px)').matches)setFiltersOpen(false)
    const params=new URLSearchParams(window.location.search)
    const q=params.get('q')||''
    setQuery(q)
    setDebouncedQuery(q)
    setSortMode(urlSort(params.get('sort')))
    const fandom=params.get('fandom')||''
    if(fandom)setFilters(current=>({...current,fandom}))
    setUrlReady(true)
  },[])

  useEffect(()=>{
    const timer=window.setTimeout(()=>setDebouncedQuery(query.trim()),220)
    return()=>window.clearTimeout(timer)
  },[query])

  useEffect(()=>{
    const handler=(event:KeyboardEvent)=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){
        event.preventDefault()
        searchRef.current?.focus()
      }
    }
    document.addEventListener('keydown',handler)
    return()=>document.removeEventListener('keydown',handler)
  },[])

  useEffect(()=>{
    if(!supabase){setAuthReady(true);return}
    let active=true
    const receive=(id:string|null)=>{
      if(!active)return
      if(viewerRef.current!==id){
        viewerRef.current=id;searchRequest.current?.abort();suggestionRequest.current?.abort()
        setResults([]);setTotal(0);setSuggestions({});setSuggestionsOpen(false);setSaved([]);setLoading(true);setPage(0)
      }
      setViewerId(id);setAuthenticated(!!id);setAuthReady(true)
    }
    const epoch=++viewerEpoch.current
    void getVerifiedBrowserUser(supabase).then(({data})=>{if(epoch===viewerEpoch.current)receive(data.user?.id||null)}).catch(()=>{if(epoch===viewerEpoch.current)receive(null)})
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='INITIAL_SESSION')return
      ++viewerEpoch.current;receive(session?.user.id||null)
    })
    return()=>{active=false;++viewerEpoch.current;subscription.unsubscribe()}
  },[supabase])

  useEffect(()=>{
    if(!supabase||!viewerId||!savedSearchesEnabled){setSaved([]);return}
    const controller=new AbortController()
    void supabase.rpc('saved_searches_list').abortSignal(controller.signal).then(({data,error})=>{
      if(!controller.signal.aborted&&!error&&viewerRef.current===viewerId)setSaved((data||[]) as SavedSearch[])
    })
    return()=>controller.abort()
  },[supabase,viewerId,savedSearchesEnabled])

  const load=useCallback(async()=>{
    if(!supabase){setError('Supabase não configurado.');setLoading(false);return}
    if(!urlReady||!authReady)return
    searchRequest.current?.abort();const controller=new AbortController();searchRequest.current=controller
    setLoading(true)
    setError('')
    const {data,error:searchError}=await supabase.rpc('search_works',{
      search_text:debouncedQuery||null,
      fandom_filter:filters.fandom||null,
      rating_filter:filters.rating||null,
      status_filter:filters.status||null,
      min_words:filters.minWords?Number(filters.minWords):0,
      include_tag:filters.includeTag||null,
      exclude_tag:filters.excludeTag||null,
      hide_explicit:filters.hideExplicit,
      sort_mode:sortMode,
      page_size:PAGE_SIZE,
      page_offset:page*PAGE_SIZE,
    }).abortSignal(controller.signal)
    if(controller.signal.aborted)return
    if(searchError){
      reportClientIssue('explore-search')
      setError('Não foi possível carregar a busca.')
      setResults([])
      setLoading(false)
      return
    }
    const rows=((data||[]) as Record<string,unknown>[]).map(normalizeWorkCard)
    setResults(rows)
    setTotal(rows[0]?.total_count||0)
    setLoading(false)
  },[supabase,debouncedQuery,filters,sortMode,page,urlReady,authReady])

  useEffect(()=>{void load();return()=>searchRequest.current?.abort()},[load,viewerId])

  useEffect(()=>{
    if(!supabase||!urlReady||!authReady||!discoveryV2||debouncedQuery.length<2){
      setSuggestions({})
      setSuggestionsOpen(false)
      return
    }
    suggestionRequest.current?.abort();const controller=new AbortController();suggestionRequest.current=controller
    void supabase.rpc('search_suggestions',{search_text:debouncedQuery,limit_count:5}).abortSignal(controller.signal).then(({data,error})=>{
      if(!controller.signal.aborted&&!error){
        setSuggestions((data||{}) as SuggestionPayload)
        setSuggestionsOpen(suggestionsWanted.current&&Boolean(searchBoxRef.current?.contains(document.activeElement)))
      }
    })
    return()=>controller.abort()
  },[supabase,debouncedQuery,discoveryV2,urlReady,authReady,viewerId])

  async function toggleBookmark(work:WorkCardData){
    if(!supabase)return
    const epoch=viewerEpoch.current
    const user=(await supabase.auth.getUser()).data.user
    if(epoch!==viewerEpoch.current)return
    if(!user){
      window.location.href='/explore?auth=login&return='+encodeURIComponent('/explore')
      return
    }
    if(viewerRef.current!==user.id)return
    const {data,error:bookmarkError}=await supabase.rpc('toggle_bookmark',{target_work:work.id})
    if(epoch!==viewerEpoch.current||viewerRef.current!==user.id)return
    if(bookmarkError){
      setError('Não foi possível atualizar o bookmark.')
      return
    }
    const bookmarked=Boolean(data)
    setResults(current=>current.map(item=>item.id===work.id?{
      ...item,
      bookmarked,
      bookmarks_count:Math.max(0,item.bookmarks_count+(bookmarked?1:-1)),
    }:item))
  }

  function clearFilters(){
    setFilters(EMPTY_FILTERS)
    setQuery('')
    setDebouncedQuery('')
    setPage(0)
  }

  function applySaved(item:SavedSearch){
    setQuery(item.query||'')
    setDebouncedQuery(item.query||'')
    const f=item.filters||{}
    setFilters({
      fandom:String(f.fandom||''),
      rating:String(f.rating||''),
      status:String(f.status||''),
      minWords:String(f.minWords||''),
      includeTag:String(f.includeTag||''),
      excludeTag:String(f.excludeTag||''),
      hideExplicit:Boolean(f.hideExplicit),
    })
    const sort=String(f.sortMode||'recent')
    setSortMode(sort==='hot'||sort==='long'?sort:'recent')
    setPage(0)
  }

  async function saveCurrentSearch(){
    if(!supabase||!savedSearchesEnabled)return
    if(!authenticated){
      window.location.href='/explore?auth=login&return=%2Fexplore'
      return
    }
    const actor=viewerRef.current,epoch=viewerEpoch.current
    const name=window.prompt('Nome para esta busca salva:')
    if(!name?.trim()||!actor||viewerRef.current!==actor||viewerEpoch.current!==epoch)return
    const {error:saveError}=await supabase.rpc('saved_search_upsert',{
      target_id:null,
      search_name:name.trim(),
      search_query:query,
      search_filters:{...filters,sortMode},
    })
    if(viewerRef.current!==actor||viewerEpoch.current!==epoch)return
    if(saveError){
      setError('Não foi possível salvar essa busca.')
      return
    }
    const {data}=await supabase.rpc('saved_searches_list')
    if(viewerRef.current!==actor||viewerEpoch.current!==epoch)return
    setSaved((data||[]) as SavedSearch[])
  }

  async function deleteSaved(id:string){
    if(!supabase||!viewerRef.current)return
    const actor=viewerRef.current,epoch=viewerEpoch.current
    const {error:deleteError}=await supabase.rpc('saved_search_delete',{target_id:id})
    if(viewerRef.current!==actor||viewerEpoch.current!==epoch)return
    if(deleteError){
      setError('Não foi possível excluir essa busca.')
      return
    }
    setSaved(current=>current.filter(item=>item.id!==id))
  }

  const activeFilterCount=Object.entries(filters).filter(([,v])=>typeof v==='boolean'?v:Boolean(v)).length
  const totalPages=Math.max(1,Math.ceil(total/PAGE_SIZE))
  const filterLabel=activeFilterCount?' ('+activeFilterCount+')':''

  const topbar=<>
    <div className="global-search explore-v47-search" ref={searchBoxRef}
      onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null)){suggestionsWanted.current=false;setSuggestionsOpen(false)}}}
      onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();searchRef.current?.focus();suggestionsWanted.current=false;setSuggestionsOpen(false)}}}>
      <span aria-hidden="true"><NovaIcon name="search" size={18}/></span>
      <input
        ref={searchRef}
        type="search"
        value={query}
        onChange={e=>{suggestionsWanted.current=true;setSuggestionsOpen(false);setQuery(e.target.value);setPage(0)}}
        onFocus={()=>{suggestionsWanted.current=true;if(debouncedQuery.length>=2)setSuggestionsOpen(true)}}
        onClick={()=>{suggestionsWanted.current=true;if(debouncedQuery.length>=2)setSuggestionsOpen(true)}}
        placeholder={t("Buscar obras, autores, fandoms ou tags…")}
        aria-label={t("Buscar obras, autores, fandoms ou tags")}
        autoComplete="off"
      />
      <kbd>Ctrl K</kbd>
      {discoveryV2&&suggestionsOpen&&debouncedQuery.length>=2?<div className="search-suggestions-v47" onMouseDown={e=>e.preventDefault()}>
        {(suggestions.works||[]).length?<section><span>{t("OBRAS")}</span>{suggestions.works?.map(item=><Link key={item.id} href={'/works/'+item.id} onClick={()=>setSuggestionsOpen(false)}><NovaIcon name="book" size={16}/><div><strong>{item.title}</strong><small>{t("por @")}{item.author_username}</small></div></Link>)}</section>:null}
        {(suggestions.authors||[]).length?<section><span>{t("AUTORES")}</span>{suggestions.authors?.map(item=><Link key={item.id} href={'/users/'+encodeURIComponent(item.username)} onClick={()=>setSuggestionsOpen(false)}><NovaIcon name="user" size={16}/><div><strong>{item.display_name}</strong><small>@{item.username} · {item.followers} {t("seguidores")}</small></div></Link>)}</section>:null}
        {(suggestions.fandoms||[]).length?<section><span>FANDOMS</span>{suggestions.fandoms?.map(item=><Link key={item.id} href={'/fandoms/'+encodeURIComponent(item.slug)} onClick={()=>setSuggestionsOpen(false)}><span>✦</span><div><strong>{item.name}</strong><small>{item.work_count} {t("obras")}</small></div></Link>)}</section>:null}
        {(suggestions.tags||[]).length?<section><span>TAGS</span>{suggestions.tags?.map(item=>{
          const prefix=item.type==='CHARACTER'?'/characters/':item.type==='RELATIONSHIP'?'/relationships/':'/tags/'
          return <Link key={item.id} href={prefix+encodeURIComponent(item.slug)} onClick={()=>setSuggestionsOpen(false)}><NovaIcon name="filter" size={16}/><div><strong>{item.name}</strong><small>{item.work_count} {t("obras")}</small></div></Link>
        })}</section>:null}
        {!((suggestions.works||[]).length||(suggestions.authors||[]).length||(suggestions.fandoms||[]).length||(suggestions.tags||[]).length)?<p>{t("Nenhuma sugestão direta. Continue digitando para buscar no arquivo.")}</p>:null}
      </div>:null}
    </div>
    <button className="secondary-button explore-v47-filter-toggle" type="button" aria-label={t('Filtros')+filterLabel} aria-expanded={filtersOpen} aria-controls="explore-v47-filter-panel" onClick={()=>setFiltersOpen(v=>!v)}><NovaIcon name="filter" size={17}/><span>{t("Filtros")}{filterLabel}</span></button>
  </>

  return <WorkspaceShell active="explore" fandoms={fandoms} topbar={topbar}>
    <section className="view active explore-v47">
      <header className="explore-v47-hero">
        <div>
          <p className="eyebrow">Discovery 2.0</p>
          <h1>{t("Encontre exatamente o que quer — ou algo que não esperava.")}</h1>
          <p>{t("Busca por obra, autor, fandom e tags com sugestões instantâneas, filtros salvos e descoberta transparente.")}</p>
        </div>
        <div className="explore-v47-tools">
          {savedSearchesEnabled?<button className="secondary-button" type="button" onClick={()=>void saveCurrentSearch()}><NovaIcon name="bookmark" size={18}/>{' '}{t("Salvar busca")}</button>:null}
        </div>
      </header>

      {savedSearchesEnabled&&saved.length?<div className="saved-searches-v47"><span>{t("BUSCAS SALVAS")}</span>{saved.slice(0,6).map(item=><div key={item.id}><button type="button" onClick={()=>applySaved(item)}>{item.name}</button><button type="button" aria-label={t('Excluir')+' '+item.name} onClick={()=>void deleteSaved(item.id)}><NovaIcon name="close" size={13}/></button></div>)}</div>:null}

      <div className={'explore-v47-layout '+(filtersOpen?'with-filters':'without-filters')}>
        {filtersOpen?<aside id="explore-v47-filter-panel" className="filters-panel explore-v47-filters">
          <div className="filter-head"><div><p className="eyebrow">{t("Refinar")}</p><strong>{new Intl.NumberFormat(locale).format(total)} {t("resultados")}</strong></div><button className="text-button" type="button" onClick={clearFilters}>{t("Limpar")}</button></div>
          <label>Fandom<select aria-label="Fandom" value={filters.fandom} onChange={e=>{setFilters(v=>({...v,fandom:e.target.value}));setPage(0)}}><option value="">{t("Todos")}</option>{fandoms.map(f=><option key={f.id} value={f.slug}>{f.name}</option>)}</select></label>
          <label>{t("Classificação")}<select aria-label={t("Classificação")} value={filters.rating} onChange={e=>{setFilters(v=>({...v,rating:e.target.value}));setPage(0)}}><option value="">{t("Todas")}</option><option value="GENERAL">{t("Livre")}</option><option value="TEEN">Teen</option><option value="MATURE">Mature</option><option value="EXPLICIT">Explicit</option><option value="NOT_RATED">{t("Não classificada")}</option></select></label>
          <label>Status<select aria-label="Status" value={filters.status} onChange={e=>{setFilters(v=>({...v,status:e.target.value}));setPage(0)}}><option value="">{t("Todos")}</option><option value="ONGOING">{t("Em andamento")}</option><option value="COMPLETE">{t("Concluída")}</option><option value="HIATUS">{t("Hiato")}</option></select></label>
          <label>{t("Mínimo de palavras")}<input aria-label={t("Mínimo de palavras")} type="number" min="0" step="1000" value={filters.minWords} onChange={e=>{setFilters(v=>({...v,minWords:e.target.value}));setPage(0)}} placeholder={t("Ex.: 10000")}/></label>
          <label>{t("Incluir tag")}<input aria-label={t("Incluir tag")} value={filters.includeTag} onChange={e=>{setFilters(v=>({...v,includeTag:e.target.value}));setPage(0)}} placeholder={t("Ex.: slow burn")}/></label>
          <label>{t("Excluir tag")}<input aria-label={t("Excluir tag")} value={filters.excludeTag} onChange={e=>{setFilters(v=>({...v,excludeTag:e.target.value}));setPage(0)}} placeholder={t("Ex.: major death")}/></label>
          <label className="check-row"><input type="checkbox" checked={filters.hideExplicit} onChange={e=>{setFilters(v=>({...v,hideExplicit:e.target.checked}));setPage(0)}}/><span>{t("Ocultar conteúdo Explicit")}</span></label>
        </aside>:null}

        <section className="explore-v47-results" aria-label={t("Resultados da busca")} aria-busy={loading}>
          <div className="explore-v47-resultbar">
            <div className="explore-result-summary"><span>{debouncedQuery?t('Resultados para')+' “'+debouncedQuery+'”':t("Todo o arquivo")}</span><strong aria-live="polite">{new Intl.NumberFormat(locale).format(total)} {total===1?t("obra"):t("obras")}</strong></div>
            <div className="explore-result-controls"><div className="segmented" role="group" aria-label={t("Ordenar resultados")}>
              {(['recent','hot','long'] as SortMode[]).map(mode=><button key={mode} className={sortMode===mode?'active':''} aria-pressed={sortMode===mode} onClick={()=>{setSortMode(mode);setPage(0)}}>{mode==='recent'?t("Recentes"):mode==='hot'?t("Em alta"):t("Longas")}</button>)}
            </div><NovaWorkViewPicker value={layout} onChange={setLayout}/></div>
          </div>
          {activeFilterCount>0?<div className="explore-active-filter-summary"><span role="status"><NovaIcon name="filter" size={16}/>{t("Filtros ativos")}: {activeFilterCount}</span><button type="button" className="ghost-button" onClick={clearFilters}>{t("Limpar filtros")}</button></div>:null}

          {error?<div className="community-message error">{translateKnownMessage(error)}<button type="button" onClick={()=>void load()}>{t("Tentar novamente")}</button></div>:null}
          {loading?<div className="feed-skeleton">{Array.from({length:9}).map((_,i)=><div key={i}/>)}</div>:null}
          {!loading&&!error&&results.length?(DISCOVERY_SHELVES_ENABLED&&layout==='shelf'?<NovaBookShelf works={results} title={t("Estante de resultados")} alwaysOpen initialLimit={PAGE_SIZE} discoveryDetails onBookmark={id=>{const item=results.find(w=>w.id===id);if(item)void toggleBookmark(item)}}/>:<div className={'work-grid '+(layout==='list'?'list':'')}>{results.map(work=><WorkCard key={work.id} work={work} onOpen={id=>{window.location.href='/works/'+id}} onBookmark={item=>void toggleBookmark(item)}/>)}</div>):null}
          {!loading&&!error&&!results.length?<section className="studio-empty large"><span><NovaIcon name="search" size={32}/></span><h2>{t("Nada encontrado")}</h2><p>{t("Tente remover um filtro, usar outra tag ou buscar por um termo mais amplo.")}</p><button className="secondary-button" onClick={clearFilters}>{t("Limpar filtros")}</button></section>:null}

          {!loading&&totalPages>1?<nav className="pagination explore-v47-pagination" aria-label={t("Páginas")}><button disabled={page<=0} onClick={()=>setPage(v=>Math.max(0,v-1))}>{t("← Anterior")}</button><span>{t("Página")}{' '}{page+1} de {totalPages}</span><button disabled={page>=totalPages-1} onClick={()=>setPage(v=>Math.min(totalPages-1,v+1))}>{t("Próxima →")}</button></nav>:null}
        </section>
      </div>
    </section>
  </WorkspaceShell>
}
