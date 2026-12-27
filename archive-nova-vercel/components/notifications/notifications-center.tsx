'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import {createClient,getVerifiedBrowserUser} from '@/lib/supabase/client'
import {useAuthorizedListPayload} from '@/hooks/use-authorized-list-payload'
import { NovaHeader } from '@/components/shared/nova-header'
import { NovaIcon, type NovaIconName } from '@/components/ui/nova-icon'
import type { NotificationItem } from '@/lib/types'

type Category='ALL'|'SOCIAL'|'COMMENTS'|'UPDATES'|'SYSTEM'

function labelFor(item:NotificationItem,tr:(s:string)=>string=(s)=>s):{icon:NovaIconName;title:string;body:string;category:Category}{
  const actor=item.actor_display_name||item.actor_username||tr('Alguém')
  if(item.type==='KUDOS')return{icon:'heart',title:actor+' '+tr('deixou kudos'),body:item.work_title?tr('em')+' “'+item.work_title+'”':tr('em uma das suas obras.'),category:'SOCIAL'}
  if(item.type==='COMMENT')return{icon:'comment',title:actor+' '+tr('comentou'),body:item.work_title?tr('em')+' “'+item.work_title+'”':tr('em uma das suas obras.'),category:'COMMENTS'}
  if(item.type==='COMMENT_REPLY')return{icon:'reply',title:actor+' '+tr('respondeu seu comentário'),body:item.work_title?tr('em')+' “'+item.work_title+'”':'',category:'COMMENTS'}
  if(item.type==='NEW_FOLLOWER')return{icon:'plus',title:actor+' '+tr('começou a seguir você'),body:tr('Um novo leitor entrou no seu arquivo.'),category:'SOCIAL'}
  if(item.type==='NEW_CHAPTER')return{icon:'write',title:tr('Novo capítulo publicado'),body:item.work_title?'“'+item.work_title+'” '+tr('foi atualizada.'):tr('Uma obra que você acompanha foi atualizada.'),category:'UPDATES'}
  if(item.type.includes('COLLAB')||item.type.includes('CONTRIB')||item.type.includes('BETA'))return{icon:'branch',title:tr('Atividade de colaboração'),body:actor+' '+tr('enviou uma atualização para você.'),category:'UPDATES'}
  if(item.type.includes('REPORT')||item.type.includes('MODERAT'))return{icon:'shield',title:tr('Atualização de moderação'),body:item.work_title||tr('Há uma atualização administrativa no seu arquivo.'),category:'SYSTEM'}
  return{icon:'bell',title:tr('Nova atividade'),body:item.work_title||'',category:'SYSTEM'}
}

function relativeDate(value:string,locale:string){
  const date=new Date(value)
  if(!Number.isFinite(date.getTime()))return ''
  const diff=Math.max(0,Date.now()-date.getTime())
  const minutes=Math.floor(diff/60000),hours=Math.floor(minutes/60),days=Math.floor(hours/24)
  const relative=new Intl.RelativeTimeFormat(locale,{numeric:'auto',style:'short'})
  if(minutes<1)return relative.format(0,'second')
  if(minutes<60)return relative.format(-minutes,'minute')
  if(hours<24)return relative.format(-hours,'hour')
  if(days<7)return relative.format(-days,'day')
  return new Intl.DateTimeFormat(locale,{day:'2-digit',month:'short'}).format(date)
}

function groupLabel(value:string){
  const date=new Date(value)
  const now=new Date()
  const startToday=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime()
  const startItem=new Date(date.getFullYear(),date.getMonth(),date.getDate()).getTime()
  const days=Math.round((startToday-startItem)/86400000)
  if(days<=0)return'Hoje'
  if(days===1)return'Ontem'
  if(days<7)return'Esta semana'
  return'Anteriores'
}

const CATEGORIES:Array<{key:Category;label:string}>=[
  {key:'ALL',label:'Todas'},
  {key:'SOCIAL',label:'Social'},
  {key:'COMMENTS',label:'Comentários'},
  {key:'UPDATES',label:'Atualizações'},
  {key:'SYSTEM',label:'Sistema'},
]

export function NotificationsCenter(){
 const { t, locale, translateKnownMessage } = useUiLocale()
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const [onlyUnread,setOnlyUnread]=useState(false)
  const [category,setCategory]=useState<Category>('ALL')
  const args=useMemo(()=>({limit_count:100,unread_only:onlyUnread}),[onlyUnread])
  const {payload,loading,error,load,update,viewerId,viewerReady,viewerIs}=useAuthorizedListPayload<{items?:NotificationItem[];unread_count?:number}>(supabase,'notifications_feed',args,'Não foi possível carregar as notificações.',true)
  const items=viewerId&&Array.isArray(payload?.items)?payload.items:[]
  const unread=viewerId?Number(payload?.unread_count||0):0
  const [actionError,setActionError]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{setActionError('');setBusy(false)},[viewerId,onlyUnread])
  async function markAll(){
    if(!supabase||!viewerId||busy)return
    const id=viewerId
    if(!viewerIs(id))return
    setBusy(true);setActionError('')
    try{
      const checked=(await getVerifiedBrowserUser(supabase)).data.user?.id
      if(checked!==id||!viewerIs(id))return
      const result=await supabase.rpc('mark_all_notifications_read')
      if(!viewerIs(id))return
      if(result.error){setActionError('Não foi possível marcar as notificações.');return}
      await load()
    }catch{if(viewerIs(id))setActionError('Não foi possível marcar as notificações.')}
    finally{if(viewerIs(id))setBusy(false)}
  }
  async function openNotification(item:NotificationItem){
    if(!supabase||!viewerId||busy)return
    const id=viewerId
    if(!viewerIs(id))return
    setBusy(true);setActionError('')
    try{
      const checked=(await getVerifiedBrowserUser(supabase)).data.user?.id
      if(checked!==id||!viewerIs(id))return
      if(!item.read_at){
        const result=await supabase.rpc('mark_notification_read',{target_notification:item.id})
        if(!viewerIs(id))return
        if(result.error){setActionError('Não foi possível marcar a notificação.');return}
        update(current=>({...current,items:onlyUnread?(current.items||[]).filter(entry=>entry.id!==item.id):(current.items||[]).map(entry=>entry.id===item.id?{...entry,read_at:new Date().toISOString()}:entry),unread_count:Math.max(0,Number(current.unread_count||0)-1)}))
      }
      if(!viewerIs(id))return
      if(item.work_id)window.location.href='/works/'+encodeURIComponent(item.work_id)
      else if(item.actor_username)window.location.href='/users/'+encodeURIComponent(item.actor_username)
    }catch{if(viewerIs(id))setActionError('Não foi possível abrir a notificação.')}
    finally{if(viewerIs(id))setBusy(false)}
  }

  const filtered=items.filter(item=>category==='ALL'||labelFor(item).category===category)
  const grouped=filtered.reduce<Record<string,NotificationItem[]>>((acc,item)=>{
    const label=groupLabel(item.created_at)
    ;(acc[label]??=[]).push(item)
    return acc
  },{})
  const groupOrder=['Hoje','Ontem','Esta semana','Anteriores']

  if(configured&&!viewerReady)return <><NovaHeader title={t("Notificações")}/><main className="notifications-page"><div className="studio-loading"><span/><h1>{t("Carregando atividade…")}</h1></div></main></>
  if(!viewerId)return <><NovaHeader title={t("Notificações")}/><main className="notifications-page"><div className="studio-gate"><span><NovaIcon name="bell" size={34}/></span><h1>{t("Entre para ver sua atividade.")}</h1><p>{t("Kudos, comentários, seguidores e novos capítulos aparecem aqui.")}</p><Link className="primary-button" href="/explore?auth=login&return=/notifications">{t("Entrar")}</Link></div></main></>

  return <>
    <NovaHeader title={t("Notificações")}/>
    <main className="notifications-page notifications-v47 nova-notification-polished">
      <section className="notifications-head">
        <div><p className="eyebrow">{t("Notificações 2.0")}</p><h1>{t("Sua atividade, sem ruído.")}</h1><p>{t("Filtre conversas, atualizações e atividade social sem perder o que realmente importa.")}</p></div>
        <div className="notifications-head-actions">
          <button className={'secondary-button '+(onlyUnread?'active':'')} aria-pressed={onlyUnread} onClick={()=>setOnlyUnread(value=>!value)}>{t("Somente não lidas")}</button>
          <button className="primary-button" disabled={!unread||busy||loading} onClick={()=>void markAll()}>{t("Marcar todas como lidas")}</button><Link className="secondary-button" href="/settings/notifications" prefetch={false}>{t("Preferências")}</Link>
        </div>
      </section>

      {error||actionError?<div className="studio-alert error" role="status">{translateKnownMessage(error||actionError)}</div>:null}

      <section className="notifications-v47-dashboard">
        <div className="notifications-summary">
          <span className="notification-orb"><NovaIcon name="bell" size={24}/>{unread>0?<i/>:null}</span>
          <div><strong>{new Intl.NumberFormat(locale).format(unread)}</strong><span>{t(unread===1?"Não lida":"Não lidas")}</span></div>
        </div>
        <div className="notifications-category-tabs" role="group" aria-label={t("Categorias de notificações")}>
          {CATEGORIES.map(item=>{
            const count=item.key==='ALL'?items.length:items.filter(notification=>labelFor(notification).category===item.key).length
            return <button key={item.key} className={category===item.key?'active':''} aria-pressed={category===item.key} onClick={()=>setCategory(item.key)}><span>{translateKnownMessage(item.label)}</span><b>{count}</b></button>
          })}
        </div>
      </section>

      {loading?<div className="studio-loading compact"><span/><h2>{t("Atualizando…")}</h2></div>:null}

      {!loading?<section className="notifications-grouped-v47">
        {groupOrder.map(group=>{
          const rows=grouped[group]||[]
          if(!rows.length)return null
          return <section key={group} className="notification-group-v47">
            <header><h2>{translateKnownMessage(group)}</h2><span>{rows.length}</span></header>
            <div className="notification-list">
              {rows.map(item=>{
                const copy=labelFor(item,translateKnownMessage)
                const solid=copy.icon==='heart'&&!item.read_at
                return <button className={'notification-row '+(item.read_at?'':'unread')} key={item.id} disabled={busy} onClick={()=>void openNotification(item)}>
                  <span className={'notification-icon category-'+copy.category.toLowerCase()}><NovaIcon name={copy.icon} size={20} variant={solid?'solid':'outline'}/></span>
                  <div className="notification-copy"><div><strong>{copy.title}</strong>{!item.read_at?<i aria-label={t("Não lida")} role="img"/>:null}</div><p>{copy.body}</p><small>{relativeDate(item.created_at,locale)}</small></div>
                  <span className="notification-arrow"><NovaIcon name="arrowRight" size={16}/></span>
                </button>
              })}
            </div>
          </section>
        })}
        {!filtered.length?<div className="studio-empty large"><span><NovaIcon name="bell" size={30}/></span><h2>{t(onlyUnread?'Tudo lido':'Nenhuma atividade nesta categoria')}</h2><p>{t(onlyUnread?'Você está em dia com sua atividade.':'Quando algo correspondente acontecer, aparecerá aqui.')}</p></div>:null}
      </section>:null}
    </main>
  </>
}
