'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { safeExternalUrl } from '@/lib/safe-external-url'
import { filterPostMediaUrls } from '@/lib/post-media'

import Link from 'next/link'
import { useEffect, useMemo, useState, useRef } from 'react'
import type { User } from '@supabase/supabase-js'
import { createClient, getVerifiedBrowserUser } from '@/lib/supabase/client'
import { NovaHeader } from '@/components/shared/nova-header'
import {WorkCoverThumb} from '@/components/shared/work-cover-thumb'
import { NovaBookShelf } from '@/components/shared/nova-bookshelf'
import { ContributionHeatmap } from '@/components/profile/contribution-heatmap'
import { NovaIcon } from '@/components/ui/nova-icon'
import { useNovaConfirm } from '@/components/ui/nova-confirm'
import { normalizeWorkCard } from '@/lib/work-normalize'
import { PROFILE_MEDIA_ENABLED,profileMediaUrl,useProfileMedia,useProfileAnimation } from './nova-profile-media'
import {ProfileMediaReportForm} from './nova-profile-media-report'
import { BLOCK_MANAGEMENT_ENABLED } from '@/lib/nova-block-management'
import { useFeatureFlags } from '@/hooks/use-feature-flags'
import type { WorkCardData } from '@/lib/types'

function formatNumber(value:number,locale:string){return new Intl.NumberFormat(locale,{notation:value>=10000?'compact':'standard',maximumFractionDigits:1}).format(value||0)}

type PublicSeries={id:string;title:string;summary:string;slug:string|null;updated_at:string;work_count:number}
type PublicCollection={id:string;name:string;description:string|null;slug:string;updated_at:string;work_count:number}
type ProfilePayload={
  profile:{
    id:string;username:string;display_name:string|null;bio:string|null;created_at:string;
    role?:'USER'|'MODERATOR'|'ADMIN';avatar_url?:string|null;banner_url?:string|null;
    website_url?:string|null;location?:string|null;favorite_fandoms?:string[];
    featured_work_id?:string|null
  }
  stats:{works:number;words:number;hits:number;kudos:number;followers:number;following?:number}
  viewer:{is_self:boolean;following:boolean;blocked:boolean}
  works:Record<string,unknown>[]
  featured_work?:Record<string,unknown>|null
  series?:PublicSeries[]
  collections?:PublicCollection[]
}
type ProfilePost={id:string;body:string;image_urls:string[];likes_count:number;comments_count:number;created_at:string}
type CalendarDay={date:string;count:number}

export function PublicProfilePage({username}:{username:string}){
  const { t,locale,translateKnownMessage } = useUiLocale()

  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const {ask:confirmAction,dialog:confirmDialog}=useNovaConfirm()
  const [user,setUser]=useState<User|null>(null)
  const [payload,setPayload]=useState<ProfilePayload|null>(null)
  const [viewerVersion,setViewerVersion]=useState(0)
  const [loadedRoute,setLoadedRoute]=useState<string|null>(null)
  const routeRef=useRef(username);routeRef.current=username
  const viewerRef=useRef<string|null|undefined>(undefined),generation=useRef(0),request=useRef<AbortController|null>(null)
  const {media,ready:mediaReady,permissions:mediaPermissions}=useProfileMedia(supabase,loadedRoute===username?payload?.profile.id:undefined,payload?.viewer.blocked,viewerVersion)
  const hasAnimation=Boolean(media.avatar&&media.avatar.frames>1||media.banner&&media.banner.frames>1)
  const animationArea=useRef<HTMLElement>(null)
  const animation=useProfileAnimation(hasAnimation,animationArea)
  const [works,setWorks]=useState<WorkCardData[]>([])
  const [calendar,setCalendar]=useState<CalendarDay[]>([])
  const [posts,setPosts]=useState<ProfilePost[]>([])
  const [support,setSupport]=useState<{enabled:boolean}|null>(null)
  const [blockedTarget,setBlockedTarget]=useState<{id:string;actorId:string;route:string}|null>(null)
  const [reload,setReload]=useState(0)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  const { flags }=useFeatureFlags()
  const profileV2=flags.profile_v2!==false

  useEffect(()=>{
    if(!supabase){setLoading(false);setLoadedRoute(username);setError('Supabase não configurado.');return}
    let active=true,authEpoch=0
    function clear(current:User|null){
      setUser(current);setPayload(null);setWorks([]);setCalendar([]);setPosts([]);setSupport(null);setBlockedTarget(null)
      setBusy(false);setMessage('');setError('');setLoading(true);setLoadedRoute(null);setViewerVersion(v=>v+1)
    }
    function receive(current:User|null){
      if(!active)return
      const id=current?.id||null
      if(viewerRef.current===id)return
      viewerRef.current=id;const ownGeneration=++generation.current
      request.current?.abort();const controller=new AbortController();request.current=controller
      clear(current)
      const stillCurrent=()=>active&&!controller.signal.aborted&&generation.current===ownGeneration&&routeRef.current===username
      queueMicrotask(()=>{void (async()=>{
        try{
          if(!stillCurrent())return
          const {data,error:profileError}=await supabase!.rpc('get_public_profile',{profile_username:decodeURIComponent(username)}).abortSignal(controller.signal)
          if(!stillCurrent())return
          if(profileError||!data||!(data as ProfilePayload).profile?.id||!(data as ProfilePayload).stats||!(data as ProfilePayload).viewer){
            setError(profileError?.message?.includes('PROFILE_BLOCKED')?'Este perfil não está disponível para esta conta.':'Perfil não encontrado.');return
          }
          const next=data as ProfilePayload
          const [calendarResponse,supportResponse,postResponse]=await Promise.all([
            supabase!.rpc('profile_contribution_calendar',{profile_username:next.profile.username}).abortSignal(controller.signal),
            supabase!.from('creator_support_profiles').select('enabled').eq('user_id',next.profile.id).abortSignal(controller.signal).maybeSingle(),
            supabase!.from('community_posts').select('id,body,image_urls,likes_count,comments_count,created_at').eq('author_id',next.profile.id).is('deleted_at',null).order('created_at',{ascending:false}).limit(4).abortSignal(controller.signal),
          ])
          if(!stillCurrent())return
          // Commit the complete snapshot only for the same viewer and URL.
          setPayload(next);setWorks((next.works||[]).map(normalizeWorkCard))
          setCalendar((calendarResponse.error?[]:((calendarResponse.data||[]) as Array<Record<string,unknown>>)).map(row=>({date:String(row.date||''),count:Number(row.count||0)})))
          setSupport(!supportResponse.error&&supportResponse.data?{enabled:Boolean(supportResponse.data.enabled)}:null)
          setPosts(postResponse.error?[]:(postResponse.data||[]) as ProfilePost[])
        }catch{if(stillCurrent())setError('Não foi possível carregar o perfil.')}
        finally{if(stillCurrent()){setLoadedRoute(username);setLoading(false)}}
      })()})
    }
    // Each route/reload begins with a fresh identity snapshot; no old payload
    // or delayed result from the previous route may be rendered.
    viewerRef.current=undefined;clear(null)
    const first=++authEpoch
    void getVerifiedBrowserUser(supabase).then(({data})=>{if(first===authEpoch)receive(data.user||null)}).catch(()=>{if(first===authEpoch)receive(null)})
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='INITIAL_SESSION')return
      ++authEpoch;receive(session?.user||null)
    })
    return()=>{active=false;++authEpoch;viewerRef.current=undefined;++generation.current;request.current?.abort();subscription.unsubscribe()}
  },[username,supabase,reload])

  function requireLogin(){
    if(user)return true
    window.location.href='/explore?auth=login&return='+encodeURIComponent('/users/'+username)
    return false
  }

  async function toggleFollow(){
    if(!payload||!supabase||!requireLogin())return
    const epoch=generation.current,id=viewerRef.current,target=payload.profile.id
    setBusy(true)
    const {data,error:followError}=await supabase.rpc('toggle_user_subscription',{target_author:target})
    if(epoch!==generation.current||id!==viewerRef.current||routeRef.current!==username)return
    setBusy(false)
    if(followError){setMessage('Não foi possível alterar o acompanhamento deste autor.');return}
    setPayload(current=>current?{
      ...current,
      viewer:{...current.viewer,following:Boolean(data)},
      stats:{...current.stats,followers:Math.max(0,current.stats.followers+(data?1:-1))}
    }:current)
    setMessage(data?'Você agora segue este autor.':'Você deixou de seguir este autor.')
  }

  async function toggleBlock(){
    if(!payload||!supabase||!requireLogin()||!user)return
    const epoch=generation.current,id=user.id,target=payload.profile.id,handle=payload.profile.username
    const willBlock=!payload.viewer.blocked
    if(willBlock&&!(await confirmAction({
      title:'Bloquear @'+handle+'?',
      description:'As obras deste autor deixarão de aparecer para você e o acompanhamento será removido.',
      confirmLabel:'Bloquear autor',tone:'danger'
    })))return
    if(epoch!==generation.current||id!==viewerRef.current||routeRef.current!==username)return
    setBusy(true)
    const {data,error:blockError}=BLOCK_MANAGEMENT_ENABLED?await supabase.rpc('nova_set_user_block',{target_owner:id,target_user:target,desired_blocked:willBlock}):await supabase.rpc('toggle_user_block',{target_user:target})
    if(epoch!==generation.current||id!==viewerRef.current||routeRef.current!==username)return
    setBusy(false)
    if(blockError){setMessage('Não foi possível alterar o bloqueio.');return}
    if(data){
      setBlockedTarget({id:target,actorId:id,route:username})
      setPayload(null);setWorks([]);setCalendar([]);setPosts([]);setSupport(null);setViewerVersion(v=>v+1)
      setError('Autor bloqueado.');setMessage('')
    }else setReload(v=>v+1)
  }
  async function unblockJustBlocked(){
    if(!supabase||!blockedTarget||viewerRef.current!==blockedTarget.actorId||blockedTarget.route!==username||busy)return
    const epoch=generation.current,target=blockedTarget
    setBusy(true)
    const {data,error:blockError}=BLOCK_MANAGEMENT_ENABLED?await supabase.rpc('nova_set_user_block',{target_owner:target.actorId,target_user:target.id,desired_blocked:false}):await supabase.rpc('toggle_user_block',{target_user:target.id})
    if(epoch!==generation.current||viewerRef.current!==target.actorId||routeRef.current!==username)return
    setBusy(false)
    if(blockError||data){setMessage('Não foi possível confirmar o desbloqueio.');return}
    setReload(v=>v+1)
  }

  if(loading||loadedRoute!==username)return <><NovaHeader/><main className="profile-page"><div className="studio-loading"><span/><h1>{t("Carregando perfil…")}</h1></div></main></>
  if(error||!payload)return <><NovaHeader/><main className="profile-page"><div className="profile-not-found"><span>✦</span><h1>{error||'Perfil não encontrado.'}</h1><p>{t("O usuário pode ter alterado o nome, desativado a conta ou estar indisponível para você.")}</p>{blockedTarget&&blockedTarget.actorId===user?.id?<button type="button" className="secondary-button" disabled={busy} onClick={()=>void unblockJustBlocked()}>{t("Desbloquear autor")}</button>:null}{message?<p role="status">{message}</p>:null}{BLOCK_MANAGEMENT_ENABLED&&user?<Link className="secondary-button" href="/settings/blocks" prefetch={false}>{t("Gerenciar bloqueios")}</Link>:null}<Link className="primary-button" href="/explore">{t("Voltar para explorar")}</Link></div></main></>

  const {profile,stats,viewer}=payload
  const joined=new Intl.DateTimeFormat(locale,{month:'long',year:'numeric'}).format(new Date(profile.created_at))
  const featured=payload.featured_work?normalizeWorkCard(payload.featured_work):null
  const favoriteFandoms=profile.favorite_fandoms||[]
  const canBanner=!viewer.blocked&&(!PROFILE_MEDIA_ENABLED||mediaReady&&mediaPermissions?.banner_allowed),canAvatar=!viewer.blocked&&(!PROFILE_MEDIA_ENABLED||mediaReady&&mediaPermissions?.avatar_allowed)
  const safeBanner=canBanner?(media.banner?profileMediaUrl(profile.id,media.banner,animation.playing):safeExternalUrl(profile.banner_url)):null,safeAvatar=canAvatar?(media.avatar?profileMediaUrl(profile.id,media.avatar,animation.playing):safeExternalUrl(profile.avatar_url)):null,safeWebsite=safeExternalUrl(profile.website_url)

  return <>
    <NovaHeader/>
    <main className="profile-page profile-v47 nova-profile-polished">
      <section
        className={'profile-cover profile-cover-v47 '+(safeBanner?'has-image':'')}
        style={profileV2&&safeBanner?{backgroundImage:'linear-gradient(180deg,rgba(0,0,0,.02),rgba(0,0,0,.45)),url("'+safeBanner.replaceAll('"','%22')+'")'}:undefined}
      ><div className="profile-orbit one"/><div className="profile-orbit two"/></section>

      <section ref={animationArea} className="profile-hero profile-hero-v47">
        <div className="profile-avatar-large profile-avatar-v47">
          {profileV2&&safeAvatar?<img src={safeAvatar} decoding="async" referrerPolicy="no-referrer" alt={'Avatar de '+(profile.display_name||profile.username)}/>:<span>{(profile.display_name||profile.username).slice(0,1).toUpperCase()}</span>}
          <i>✦</i>
        </div>
        <div className="profile-identity">
          <p className="eyebrow">{t("Perfil público")}</p>
          <h1>{profile.display_name||profile.username}</h1>
          <div className="profile-handle-row">
            <span>@{profile.username}</span>
            {profile.role==='ADMIN'?<b className="profile-role-badge admin">{t("✦ Administrador")}</b>:profile.role==='MODERATOR'?<b className="profile-role-badge moderator">{t("◆ Moderador")}</b>:null}
          </div>
          <p className="profile-bio">{profile.bio||t("Este autor ainda não escreveu uma bio.")}</p>
          {profileV2?<div className="profile-meta-v47">
            {profile.location?<span><NovaIcon name="user" size={14}/>{profile.location}</span>:null}
            {safeWebsite?<a href={safeWebsite} target="_blank" rel="noreferrer noopener"><NovaIcon name="external" size={14}/>{t("Site")}</a>:null}
            <span>{t("No Archive Nova desde")} {joined}.</span>
          </div>:null}
          {profileV2&&favoriteFandoms.length?<div className="profile-fandoms-v47">{favoriteFandoms.map(item=><span key={item}>✦ {item}</span>)}</div>:null}
        </div>

        <div className="profile-actions">
          {viewer.is_self?
            <div className="profile-self-actions">
              {profile.role==='ADMIN'?<Link className="primary-button large" href="/admin">{t("Abrir Admin Center")}</Link>:null}
              <Link className="primary-button large" href="/dashboard">{t("Abrir Creator Studio")}</Link>
              <Link className="secondary-button large" href="/settings/profile">{t("Editar perfil")}</Link>
              <Link className="secondary-button large" href="/settings/support">{t("Configurar apoio")}</Link>
            </div>
          :
            <div className="profile-self-actions">
              <button className={'primary-button large '+(viewer.following?'following':'')} disabled={busy||viewer.blocked} onClick={()=>void toggleFollow()}>{viewer.following?<><NovaIcon name="check" size={17}/>{' '}{t("Seguindo")}</>:<><NovaIcon name="plus" size={17}/>{' '}{t("Seguir autor")}</>}</button>
              {support?.enabled?<Link className="secondary-button large support-profile-button" href={'/support/'+encodeURIComponent(profile.username)}><NovaIcon name="heart" size={17}/>{' '}{t("Apoiar")}</Link>:null}
            </div>
          }
          {profileV2&&hasAnimation&&animation.allowed?<button type="button" className="secondary-button" aria-pressed={animation.playing} onClick={()=>animation.setRequested(!animation.requested)}>{animation.playing?t('Pausar animações'):t('Reproduzir animações deste perfil')}</button>:null}
          {!viewer.is_self&&user?<button className="profile-more-button" type="button" onClick={()=>void toggleBlock()} disabled={busy}>{viewer.blocked?t('Desbloquear'):t('Bloquear')}</button>:null}
        </div>
      </section>

      {PROFILE_MEDIA_ENABLED&&profileV2&&!viewer.is_self&&user&&supabase&&mediaReady&&!viewer.blocked&&(canAvatar&&media.avatar||canBanner&&media.banner)?<ProfileMediaReportForm key={profile.id+':'+(media.avatar?.asset_id||'')+':'+(media.banner?.asset_id||'')} client={supabase} id={profile.id} media={{avatar:canAvatar?media.avatar:undefined,banner:canBanner?media.banner:undefined}}/>:null}

      {message?<div className="profile-message" role="status">{translateKnownMessage(message)}</div>:null}

      <section className="profile-stats profile-stats-v47">
        <div><strong>{formatNumber(stats.works,locale)}</strong><span>{t("obras")}</span></div>
        <div><strong>{formatNumber(stats.words,locale)}</strong><span>{t("palavras")}</span></div>
        <div><strong>{formatNumber(stats.hits,locale)}</strong><span>{t("leituras")}</span></div>
        <div><strong>{formatNumber(stats.kudos,locale)}</strong><span>kudos</span></div>
        <div><strong>{formatNumber(stats.followers,locale)}</strong><span>{t("seguidores")}</span></div>
        <div><strong>{formatNumber(stats.following||0,locale)}</strong><span>{t("seguindo")}</span></div>
      </section>

      {profileV2&&featured?<section className="profile-featured-v47">
        <div><p className="eyebrow">{t("Destaque do autor")}</p><h2>{featured.title}</h2><p>{featured.summary||t('Sem resumo.')}</p><div><span>{formatNumber(featured.word_count,locale)} {t('palavras')}</span><span>{featured.chapter_count} {t('cap.')}</span><span><NovaIcon name="heart" size={15}/> {formatNumber(featured.kudos_count,locale)}</span></div></div>
        <Link className="primary-button" href={'/works/'+featured.id}>{t("Ler obra")}{' '}<NovaIcon name="arrowRight" size={16}/></Link>
      </section>:null}

      <section className="profile-library">
        <header><div><p className="eyebrow">{t("Arquivo de")} @{profile.username}</p><h2>{t("Histórias publicadas")}</h2></div><span>{works.length} {works.length===1?t('obra'):t('obras')}</span></header>
        {works.length?<NovaBookShelf mascotVisitor mascotContext="author-shelf" works={works} localized title={t("Estante de")+' @'+profile.username} profileOwner={profile.id} orderKey={viewer.is_self?"profile:"+profile.id:undefined}/>:null}
        {works.length?<details className="profile-catalog"><summary>{t("Catálogo de obras")}</summary><div className="profile-work-grid">{works.map(work=><article className="profile-work-card" key={work.id}><div className="profile-work-card-top"><span className="rating-badge">{work.rating==='GENERAL'?'G':work.rating==='TEEN'?'T':work.rating==='MATURE'?'M':work.rating==='EXPLICIT'?'E':'?'}</span><span>{work.status==='COMPLETE'?t("Concluída"):work.status==='HIATUS'?t("Hiato"):t("Em andamento")}</span></div><div><Link className="nova-list-work-heading" href={'/works/'+work.id}><WorkCoverThumb key={work.id} id={work.id}/><h3>{work.title}</h3></Link><p>{work.summary||t('Sem resumo.')}</p></div><div className="profile-work-tags">{work.fandoms.slice(0,2).map(tag=><span key={tag}>{tag}</span>)}{work.tags.slice(0,2).map(tag=><span key={tag}>{tag}</span>)}</div><footer><span>{formatNumber(work.word_count,locale)} {t('palavras')}</span><span><NovaIcon name="heart" size={14}/> {formatNumber(work.kudos_count,locale)}</span><span><NovaIcon name="eye" size={14}/> {formatNumber(work.hits_count,locale)}</span>{work.allow_contributions?<Link href={'/works/'+work.id+'/contribute'}><NovaIcon name="branch" size={15}/>{' '}{t("Contribuir")}</Link>:null}</footer></article>)}</div></details>:<div className="studio-empty large"><span>✎</span><h2>{t("Nenhuma obra pública ainda")}</h2><p>Quando @{profile.username} publicar uma história, ela aparecerá aqui.</p></div>}
      </section>

      <ContributionHeatmap days={calendar}/>

      {profileV2&&((payload.series||[]).length||(payload.collections||[]).length)?<section className="profile-groups-v47">
        {(payload.series||[]).length?<div><header><p className="eyebrow">{t("Séries")}</p><h2>{t("Séries públicas")}</h2></header>{payload.series?.map(item=><Link key={item.id} href={'/series/'+item.id}><div><strong>{item.title}</strong><p>{item.summary||'Sem descrição.'}</p></div><span>{item.work_count} obras <NovaIcon name="arrowRight" size={15}/></span></Link>)}</div>:null}
        {(payload.collections||[]).length?<div><header><p className="eyebrow">{t("Coleções")}</p><h2>{t("Coleções públicas")}</h2></header>{payload.collections?.map(item=><Link key={item.id} href={'/collections/'+item.id}><div><strong>{item.name}</strong><p>{item.description||'Sem descrição.'}</p></div><span>{item.work_count} obras <NovaIcon name="arrowRight" size={15}/></span></Link>)}</div>:null}
      </section>:null}

      {posts.length?<section className="profile-posts"><header><div><p className="eyebrow">{t("Comunidade")}</p><h2>{t("Posts recentes")}</h2></div><Link href="/posts">{t("Ver todos os posts →")}</Link></header><div>{posts.map(post=><article key={post.id}><p>{post.body||'Post com imagem'}</p>{filterPostMediaUrls(post.image_urls).length?<img src={filterPostMediaUrls(post.image_urls)[0]} alt="Imagem do post" loading="lazy" decoding="async" referrerPolicy="no-referrer"/>:null}<footer><span><NovaIcon name="heart" size={14}/> {post.likes_count} {post.likes_count===1?'curtida':'curtidas'}</span><span><NovaIcon name="comment" size={14}/> {post.comments_count} {post.comments_count===1?'comentário':'comentários'}</span><time dateTime={post.created_at}>{new Intl.DateTimeFormat(locale,{day:'2-digit',month:'short'}).format(new Date(post.created_at))}</time></footer></article>)}</div></section>:null}

      {confirmDialog}
    </main>
  </>
}
