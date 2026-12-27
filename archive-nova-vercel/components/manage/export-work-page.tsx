'use client'

import Link from 'next/link'
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import { NovaHeader } from '@/components/shared/nova-header'
import { useUiLocale } from '@/components/shared/ui-locale'
import { createClient } from '@/lib/supabase/client'
import {usePrivateViewer,type PrivateViewer} from '@/hooks/use-private-viewer'

export function ExportWorkPage({workId}:{workId:string}){
  const {locale}=useUiLocale()
  const l=(pt:string,en:string)=>locale==='en'?en:pt
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ready,viewer}=usePrivateViewer(supabase,'work-export:'+workId)
  if(!ready)return <><NovaHeader title={l('Exportar','Export')}/><main className="export-page"><div className="studio-loading" role="status"><span/><h1>{l('Carregando sessão…','Loading session…')}</h1></div></main></>
  if(!viewer||!supabase)return <><NovaHeader title={l('Exportar','Export')}/><main className="export-page"><h1>{l('Entre para exportar sua obra.','Sign in to export your work.')}</h1><Link className="primary-button" href={'/explore?auth=login&return='+encodeURIComponent('/works/'+workId+'/export')}>{l('Entrar','Sign in')}</Link></main></>
  return <ExportSession key={viewer.epoch+':'+workId} workId={workId} supabase={supabase} viewer={viewer}/>
}

function ExportSession({workId,supabase,viewer}:{workId:string;supabase:ReturnType<typeof createClient>;viewer:PrivateViewer}){
  const {locale}=useUiLocale()
  const l=(pt:string,en:string)=>locale==='en'?en:pt
  const {authorize,isCurrent,id}=viewer
  const [title,setTitle]=useState('')
  const [state,setState]=useState<'loading'|'session'|'access'|'error'|'ready'>('loading')
  const generation=useRef(0)
  const load=useCallback(async()=>{
    const n=++generation.current,valid=()=>isCurrent()&&generation.current===n
    setState('loading');setTitle('')
    const token=await authorize();if(!valid())return
    if(!token){setState('session');return}
    const work=await supabase.from('works').select('id,title,creator_id').eq('id',workId).setHeader('Authorization','Bearer '+token).maybeSingle()
    if(!valid())return
    if(work.error){setState('error');return}
    if(!work.data||work.data.id!==workId||work.data.creator_id!==id){setState('access');return}
    setTitle(work.data.title||'');setState('ready')
  },[supabase,workId,id,authorize,isCurrent])
  useEffect(()=>{void load();return()=>{generation.current++}},[load])
  const formats=[
    {name:'EPUB',label:l('Livro digital','Digital book'),description:l('Leitores digitais e apps. Texto dos capítulos e ilustrações disponíveis.','E-readers and apps. Chapter text and available illustrations.'),detail:l('Inclui resumo e notas do autor, com sumário navegável.','Includes the synopsis and author notes, with a navigable table of contents.')},
    {name:'PDF',label:l('Documento para leitura','Reading document'),description:l('Compartilhamento e impressão, com paginação fixa.','Sharing and printing with fixed pages.'),detail:l('Capítulos navegáveis pelo painel do leitor. Fontes embarcadas; se faltarem caracteres, o original acompanha o PDF em TXT.','Navigate chapters in the reader’s bookmarks panel. Embedded fonts; if glyphs are unavailable, the original is attached as TXT.')},
    {name:'DOCX',label:l('Documento editável','Editable document'),description:l('Continue editando no Word ou em editores compatíveis.','Keep editing in Word or compatible editors.'),detail:l('Texto, notas e imagens disponíveis, com formatação simplificada.','Text, notes and available images, with simplified formatting.')},
    {name:'TXT',label:l('Texto simples','Plain text'),description:l('Cópia leve para qualquer editor de texto.','A lightweight copy for any text editor.'),detail:l('Imagens são representadas por descrições; sem formatação rica.','Images are represented by descriptions; no rich formatting.')},
  ]
  const failure={session:l('Não foi possível confirmar sua sessão.','Could not confirm your session.'),access:l('Somente o autor pode exportar esta obra.','Only the author can export this work.'),error:l('Não foi possível carregar a obra.','Could not load the work.')}
  return <><NovaHeader title={l('Exportar','Export')}/><main className="export-page export-reference-polish">
    <header><div><p className="eyebrow">{l('Backup e portabilidade','Backup & portability')}</p><h1>{l('Leve sua história com você.','Take your story with you.')}</h1><p>{l('Exporte sua própria obra sem depender do Archive Nova para manter uma cópia.','Export your own work so you can keep a copy outside Archive Nova.')}</p></div><Link className="secondary-button" href={'/works/'+workId+'/manage'}>{l('Voltar ao gerenciamento','Back to work management')}</Link></header>
    {state==='loading'?<div className="studio-loading" role="status"><span/><h2>{l('Verificando obra…','Checking work…')}</h2></div>:state!=='ready'?<section className="export-state" role="alert"><h2>{failure[state]}</h2><button className="secondary-button" onClick={()=>void load()}>{l('Tentar novamente','Try again')}</button></section>:<>
      <div className="export-work-label"><span>{l('Sua obra','Your work')}</span><strong>{title||l('Sem título','Untitled')}</strong><p>{l('Escolha um formato. O navegador gerencia o download; nenhum arquivo é publicado.','Choose a format. Your browser handles the download; no file is published.')}</p></div>
      <section className="export-grid" aria-label={l('Formatos de exportação','Export formats')}>{formats.map(({name,label,description,detail})=><article key={name}><span className="export-file-icon" aria-hidden="true">{name}</span><h2>{name}</h2><strong>{label}</strong><p>{description}</p><small>{detail}</small><a className="primary-button" href={'/api/works/'+workId+'/export?format='+name.toLowerCase()} onClick={e=>{if(!isCurrent())e.preventDefault()}}>{l('Exportar','Export')} {name}</a></article>)}</section>
      <aside className="export-note"><strong>{l('Seus dados continuam seus.','Your data stays yours.')}</strong><p>{l('Os arquivos incluem o título, os capítulos e o texto da obra. A formatação pode variar e as imagens indisponíveis viram descrições. Kudos, comentários e demais recursos sociais não são exportados.','Files include the title, chapters and text of the work. Formatting may differ and unavailable images become descriptions. Kudos, comments and other social features are not exported.')}</p><p>{l('Se o download falhar, volte a esta página e tente novamente. Guarde os arquivos em um local privado.','If a download fails, return to this page and try again. Keep your files in a private location.')}</p></aside>
    </>}
  </main></>
}
