'use client'

import Link from 'next/link'
import {lazy,Suspense,useEffect,useId,useState} from 'react'
import {createClient,getVerifiedBrowserUser} from '@/lib/supabase/client'
import {NovaWorkViewPicker,type NovaWorkView} from '@/components/shared/nova-work-view-picker'
import {NovaIcon} from '@/components/ui/nova-icon'
import type {WorkCardData} from '@/lib/types'

const Shelf=lazy(()=>import('@/components/shared/nova-bookshelf').then(m=>({default:m.NovaBookShelf})))
type Client=ReturnType<typeof createClient>
type RelatedWork=Pick<WorkCardData,'id'|'creator_id'|'title'|'author_username'|'author_display_name'|'word_count'|'chapter_count'|'summary'|'rating'|'status'|'visibility'|'published_at'>
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const limit=8
const fmt=new Intl.NumberFormat('pt-BR')
const validCount=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&n>=0?Math.floor(n):0
const ratingLabel:Record<string,string>={GENERAL:'Livre',TEEN:'Teen',MATURE:'Mature',EXPLICIT:'Explicit',NOT_RATED:'Não classificada'}

export function ReaderRelatedWorks({supabase,workId,creatorId,authorUsername,authorName,viewerId,isCurrent}:{supabase:Client;workId:string;creatorId:string;authorUsername:string;authorName:string;viewerId:string|null;isCurrent:()=>boolean}){
 const id=useId(),[open,setOpen]=useState(false)
 if(!UUID.test(workId)||!UUID.test(creatorId))return null
 return <section className="nova-reader-related" aria-label="Outras obras do autor">
  <button type="button" className="nova-reader-related-toggle" onClick={()=>setOpen(v=>!v)} aria-expanded={open} aria-controls={id}>
   <span className="nova-reader-related-icon" aria-hidden="true"><NovaIcon name="book" size={23}/></span>
   <span><strong>Outras obras do autor</strong><small>Explore até oito histórias públicas de {authorName||'quem escreveu esta obra'}.</small></span>
   <span className="nova-reader-related-chevron" aria-hidden="true">{open?'−':'+'}</span>
  </button>
  <div id={id} hidden={!open}>{open?<RelatedPanel key={workId+':'+(viewerId||'guest')} supabase={supabase} workId={workId} creatorId={creatorId} authorUsername={authorUsername} viewerId={viewerId} isCurrent={isCurrent}/>:null}</div>
 </section>
}

function RelatedPanel({supabase,workId,creatorId,authorUsername,viewerId,isCurrent}:{supabase:Client;workId:string;creatorId:string;authorUsername:string;viewerId:string|null;isCurrent:()=>boolean}){
 const [rows,setRows]=useState<RelatedWork[]>([]),[state,setState]=useState<'loading'|'ready'|'error'>('loading'),[retry,setRetry]=useState(0)
 const [view,setView]=useState<NovaWorkView>('shelf')
 useEffect(()=>{try{if(localStorage.getItem('archiveNovaShelfView:v1')==='list')setView('list')}catch{}},[])
 useEffect(()=>{
  const controller=new AbortController();const current=()=>isCurrent()&&!controller.signal.aborted
  setState('loading');setRows([])
  async function load(){
   try{
    let token:string|null=null
    if(viewerId){
     const {data}=await getVerifiedBrowserUser(supabase)
     if(!current())return
     const {data:{session}}=await supabase.auth.getSession()
     if(!current())return
     if(data.user?.id!==viewerId||session?.user.id!==viewerId){setState('error');return}
     token=session.access_token
    }
    if(!current())return
    let query=supabase.from('public_work_cards')
      .select('id,creator_id,title,author_username,author_display_name,word_count,chapter_count,summary,rating,status,visibility,published_at')
      .eq('creator_id',creatorId).eq('visibility','PUBLIC').neq('status','DRAFT').not('published_at','is',null)
      .neq('id',workId).order('updated_at',{ascending:false}).order('id',{ascending:true}).limit(limit)
    if(token)query=query.setHeader('Authorization','Bearer '+token)
    const {data,error}=await query.abortSignal(controller.signal)
    if(!current())return
    if(error){setState('error');return}
    // The view's RLS is authoritative; reject mismatched, unpublished or
    // non-public rows defensively even if a fixture/server violates the contract.
    const unique=new Map<string,RelatedWork>()
    for(const row of data||[]){
     if(row.creator_id!==creatorId||row.id===workId||!UUID.test(row.id)||row.visibility!=='PUBLIC'||!['ONGOING','COMPLETE','HIATUS'].includes(row.status)||!row.published_at||!row.title)continue
     unique.set(row.id,{...row,word_count:validCount(row.word_count),chapter_count:validCount(row.chapter_count)} as RelatedWork)
     if(unique.size>=limit)break
    }
    setRows(Array.from(unique.values()));setState('ready')
   }catch{if(current())setState('error')}
  }
  void load();return()=>controller.abort()
 },[supabase,workId,creatorId,viewerId,isCurrent,retry])
 const authorLink=authorUsername?<Link className="secondary-button" href={'/users/'+encodeURIComponent(authorUsername)}>Ver perfil do autor</Link>:null
 if(state==='loading')return <div className="nova-reader-related-panel" role="status">Buscando obras públicas…</div>
 if(state==='error')return <div className="nova-reader-related-panel"><p role="status">Não foi possível carregar as obras agora.</p><button type="button" className="secondary-button" onClick={()=>setRetry(v=>v+1)}>Tentar novamente</button> {authorLink}</div>
 if(!rows.length)return <div className="nova-reader-related-panel"><p>Nenhuma outra obra pública disponível.</p>{authorLink}</div>
 return <div className="nova-reader-related-panel">
  <div className="nova-reader-related-tools"><span>{rows.length} {rows.length===1?'obra pública':'obras públicas'}</span><NovaWorkViewPicker value={view} onChange={setView} listOnly/></div>
  {view==='shelf'?<Suspense fallback={<p role="status">Abrindo estante…</p>}><Shelf works={rows} title="Estante do autor" alwaysOpen initialLimit={limit} discoveryDetails/></Suspense>:<ul className="nova-reader-related-list" aria-label="Lista de outras obras">{rows.map(row=><li key={row.id}><Link href={'/works/'+encodeURIComponent(row.id)}><NovaIcon name="book" size={19}/><span><strong>{row.title}</strong><small>{ratingLabel[row.rating]||'Não classificada'} · {fmt.format(row.chapter_count)} cap. · {fmt.format(row.word_count)} palavras</small></span><span aria-hidden="true">›</span></Link></li>)}</ul>}
  <div className="nova-reader-related-footer">{authorLink}</div>
 </div>
}
