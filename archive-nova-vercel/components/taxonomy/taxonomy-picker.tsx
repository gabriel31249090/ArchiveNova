'use client'

import { reportClientIssue } from '@/lib/client-diagnostic'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useUiLocale } from '@/components/shared/ui-locale'

type TaxonomyKind = 'fandoms' | 'tags'
type TaxonomySuggestion = { id: string; name: string }
type SearchResult = { key: string; suggestions: TaxonomySuggestion[]; state: 'ready' | 'error' }

const normalizedLabel=(value:string)=>value.trim().toLocaleLowerCase('pt-BR')
function uniqueLabels(values: string[]) {
  const seen = new Set<string>()
  return values.map(value=>value.trim()).filter(Boolean).filter(value=>{
    const key=normalizedLabel(value)
    if(seen.has(key))return false
    seen.add(key);return true
  })
}

export function TaxonomyPicker({
  kind,label,values,onChange,required=false,placeholder,
}: {
  kind: TaxonomyKind
  label: string
  values: string[]
  onChange: (values: string[]) => void
  required?: boolean
  placeholder: string
}) {
  const {locale}=useUiLocale();const tr=(pt:string,en:string)=>locale==='en'?en:pt
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const inputId=useId(),listId=useId(),hintId=useId(),input=useRef<HTMLInputElement>(null)
  const [query,setQuery]=useState(''),[result,setResult]=useState<SearchResult|null>(null),[open,setOpen]=useState(false)
  const [active,setActive]=useState<string|null>(null),[notice,setNotice]=useState('')
  const clean=query.trim().replace(/,$/u,'').trim(),key=kind+':'+clean
  const selected=useMemo(()=>new Set(values.map(normalizedLabel)),[values])
  const duplicate=selected.has(normalizedLabel(clean))
  // A previous response is never shown for a new query, even before the
  // debounce expires. Abort requests when the query or component changes.
  useEffect(()=>{
    if(!supabase||!clean||!open)return
    const controller=new AbortController()
    const timer=window.setTimeout(async()=>{
      try{
        const table=kind==='fandoms'?'fandoms':'tags'
        let request=supabase.from(table).select('id,name').ilike('name',`%${clean}%`).limit(8)
        if(kind==='tags')request=request.eq('type','FREEFORM')
        const {data,error}=await request.abortSignal(controller.signal)
        if(controller.signal.aborted)return
        if(error){reportClientIssue('taxonomy-load');setResult({key,suggestions:[],state:'error'});return}
        setResult({key,suggestions:((data||[]) as TaxonomySuggestion[]).map(item=>({id:item.id,name:String(item.name)})),state:'ready'})
      }catch{if(!controller.signal.aborted){reportClientIssue('taxonomy-load');setResult({key,suggestions:[],state:'error'})}}
    },180)
    return()=>{window.clearTimeout(timer);controller.abort()}
  },[kind,clean,key,open,supabase])
  const suggestions=(result?.key===key?result.suggestions:[]).filter(item=>!selected.has(normalizedLabel(item.name)))
  // Dedupe equivalent labels while preserving the first canonical spelling.
  const choices=uniqueLabels(suggestions.map(item=>item.name)).map(name=>({name,create:false}))
  if(clean&&!duplicate&&!choices.some(item=>normalizedLabel(item.name)===normalizedLabel(clean)))choices.push({name:clean,create:true})
  const expanded=open&&Boolean(clean)
  const activeIndex=choices.findIndex(item=>item.name===active)
  const searching=Boolean(supabase&&clean&&result?.key!==key)
  const failed=result?.key===key&&result.state==='error'

  function add(value:string){
    const next=value.trim().replace(/,$/u,'').trim()
    if(!next)return
    if(selected.has(normalizedLabel(next))){setNotice('duplicate');return}
    onChange(uniqueLabels([...values,next]));setQuery('');setActive(null);setNotice('added')
    input.current?.focus();setOpen(false)
  }
  function remove(value:string){
    onChange(values.filter(item=>item!==value));setActive(null);setNotice('removed');input.current?.focus()
  }
  function onKeyDown(event:KeyboardEvent<HTMLInputElement>){
    if(event.nativeEvent.isComposing||event.keyCode===229)return
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      if(!clean||!choices.length)return
      event.preventDefault();setOpen(true)
      const next=event.key==='ArrowDown'?(activeIndex+1)%choices.length:(activeIndex<=0?choices.length-1:activeIndex-1)
      setActive(choices[next].name)
    }else if(event.key==='Escape'&&expanded){event.preventDefault();setOpen(false);setActive(null)}
    else if(event.key==='Enter'||event.key===','){
      event.preventDefault();if(!clean)return
      add(event.key==='Enter'&&expanded&&activeIndex>=0?choices[activeIndex].name:clean)
    }else if(event.key==='Backspace'&&!query&&values.length){event.preventDefault();remove(values[values.length-1])}
  }
  useEffect(()=>{
    if(!expanded||activeIndex<0)return
    document.getElementById(listId+'-'+activeIndex)?.scrollIntoView({block:'nearest'})
  },[expanded,activeIndex,listId])

  return (
    <div className="taxonomy-field" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget)){setOpen(false);setActive(null)}}}>
      <div className="taxonomy-label-row"><label htmlFor={inputId}>{label}{required?<span aria-hidden="true"> *</span>:null}</label><small>{values.length.toLocaleString(locale)} {values.length===1?tr('selecionado','selected'):tr('selecionados','selected')}</small></div>
      <div className="taxonomy-control" onClick={event=>{if(event.target===event.currentTarget)input.current?.focus()}}>
        {values.map(value=><span className="taxonomy-chip" key={value}><span>{value}</span><button type="button" aria-label={tr('Remover','Remove')+' '+value} onClick={()=>remove(value)}>×</button></span>)}
        <input ref={input} id={inputId} role="combobox" aria-autocomplete="list" aria-expanded={expanded&&choices.length>0} aria-controls={expanded&&choices.length?listId:undefined} aria-activedescendant={expanded&&activeIndex>=0?listId+'-'+activeIndex:undefined} aria-describedby={hintId} aria-required={required&&!values.length} value={query} onChange={event=>{setQuery(event.target.value);setActive(null);setNotice('');setOpen(true)}} onKeyDown={onKeyDown} onFocus={()=>setOpen(true)} placeholder={values.length?tr('Adicionar mais…','Add more…'):placeholder} maxLength={220}/>
      </div>
      {expanded?<div className="taxonomy-results">
        {searching?<p className="taxonomy-feedback" role="status">{tr('Buscando sugestões…','Searching suggestions…')}</p>:failed?<p className="taxonomy-feedback" role="status">{tr('Sugestões indisponíveis. Você ainda pode digitar um nome.','Suggestions unavailable. You can still enter a name.')}</p>:null}
        {choices.length?<div className="taxonomy-suggestions" id={listId} role="listbox" aria-label={tr('Sugestões','Suggestions')}>
          {choices.map((item,index)=><button type="button" role="option" tabIndex={-1} aria-selected={activeIndex===index} id={listId+'-'+index} key={item.name} className={item.create?'taxonomy-create':undefined} onMouseDown={event=>event.preventDefault()} onClick={()=>add(item.name)}><span aria-hidden="true">{item.create?'＋':'✦'}</span><strong>{item.create?tr('Usar','Use')+' “'+item.name+'”':item.name}</strong><small>{item.create?tr('Criar se ainda não existir','Create if it does not exist'):kind==='fandoms'?tr('Fandom existente','Existing fandom'):tr('Tag existente','Existing tag')}</small></button>)}
        </div>:null}
        {duplicate?<p className="taxonomy-feedback" role="status">{tr('Este nome já está selecionado.','This name is already selected.')}</p>:null}
      </div>:null}
      <p className="taxonomy-hint" id={hintId}>{tr('Digite um nome e pressione Enter. Use as setas para escolher sugestões; Esc fecha a lista.','Type a name and press Enter. Use arrow keys to choose suggestions; Esc closes the list.')}</p>
      {notice&&!(notice==='duplicate'&&expanded)?<p className="taxonomy-feedback" role="status">{notice==='added'?tr('Adicionado.','Added.'):notice==='removed'?tr('Removido.','Removed.'):tr('Este nome já está selecionado.','This name is already selected.')}</p>:null}
    </div>
  )
}
