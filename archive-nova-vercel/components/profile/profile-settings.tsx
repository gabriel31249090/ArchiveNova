'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { safeExternalUrl } from '@/lib/safe-external-url'

import Link from 'next/link'
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { NovaHeader } from '@/components/shared/nova-header'
import { NovaIcon } from '@/components/ui/nova-icon'
import { PROFILE_MEDIA_ENABLED, ProfileMediaUpload, profileMediaUrl, useProfileMedia } from './nova-profile-media'
import { useFeatureFlags } from '@/hooks/use-feature-flags'

type OwnWork={id:string;title:string;status:string;visibility:string}

export function ProfileSettings({privacyRequestsEnabled=false}:{privacyRequestsEnabled?:boolean}) {
  const { t,translateKnownMessage } = useUiLocale()

  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const [user,setUser]=useState<User|null>(null)
  const [username,setUsername]=useState('')
  const [displayName,setDisplayName]=useState('')
  const [bio,setBio]=useState('')
  const [avatarUrl,setAvatarUrl]=useState('')
  const [bannerUrl,setBannerUrl]=useState('')
  const [websiteUrl,setWebsiteUrl]=useState('')
  const {media,update}=useProfileMedia(supabase,user?.id)
  const safeBanner=user&&media.banner?profileMediaUrl(user.id,media.banner):safeExternalUrl(bannerUrl),safeAvatar=user&&media.avatar?profileMediaUrl(user.id,media.avatar):safeExternalUrl(avatarUrl),safeWebsite=safeExternalUrl(websiteUrl)
  const [location,setLocation]=useState('')
  const [favoriteFandoms,setFavoriteFandoms]=useState('')
  const [featuredWorkId,setFeaturedWorkId]=useState('')
  const [works,setWorks]=useState<OwnWork[]>([])
  const [loading,setLoading]=useState(true)
  const [ready,setReady]=useState(false)
  const viewer=useRef<string|null>(null)
  const epoch=useRef(0)
  const noticeTimer=useRef<number|undefined>(undefined)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  const { flags }=useFeatureFlags()
  const profileV2=flags.profile_v2!==false

  useEffect(()=>{
    if(!supabase){setLoading(false);return}
    let active=true,reloadTimer:number|undefined
    const clearDraft=()=>{
      setReady(false);setUser(null);setUsername('');setDisplayName('');setBio('')
      setAvatarUrl('');setBannerUrl('');setWebsiteUrl('');setLocation('')
      setFavoriteFandoms('');setFeaturedWorkId('');setWorks([])
      setBusy(false);setMessage('');setError('')
      if(noticeTimer.current!==undefined){window.clearTimeout(noticeTimer.current);noticeTimer.current=undefined}
    }
    async function load(){
      const request=++epoch.current
      clearDraft();setLoading(true)
      try {
        const current=(await supabase!.auth.getUser()).data.user||null
        if(!active||request!==epoch.current)return
        viewer.current=current?.id||null;setUser(current)
        if(!current)return
        const [profileResponse,worksResponse]=await Promise.all([
          supabase!.rpc('nova_get_my_profile_settings'),
          supabase!.from('public_work_cards').select('id,title,status,visibility').eq('creator_id',current.id).order('updated_at',{ascending:false}),
        ])
        if(!active||request!==epoch.current)return
        const data=profileResponse.data
        // The RPC has no caller-supplied target. Still verify that the
        // returned identity matches the authenticated UI session and refuse
        // saving an empty form if the read or own-work selector failed.
        if(profileResponse.error||worksResponse.error||!data||data.id!==current.id){
          setError('Não foi possível carregar seu perfil.');return
        }
        setUsername(String(data.username||''))
        setDisplayName(String(data.display_name||''))
        setBio(String(data.bio||''))
        setAvatarUrl(String(data.avatar_url||''))
        setBannerUrl(String(data.banner_url||''))
        setWebsiteUrl(String(data.website_url||''))
        setLocation(String(data.location||''))
        setFavoriteFandoms(Array.isArray(data.favorite_fandoms)?data.favorite_fandoms.map(String).join(', '):'')
        setFeaturedWorkId(String(data.featured_work_id||''))
        setWorks((worksResponse.data||[]).map(row=>({id:String(row.id),title:String(row.title),status:String(row.status),visibility:String(row.visibility)})))
        setReady(true)
      }catch{
        if(active&&request===epoch.current)setError('Não foi possível carregar seu perfil.')
      }finally{
        if(active&&request===epoch.current)setLoading(false)
      }
    }
    void load()
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      const next=session?.user.id||null
      if(!active||next===viewer.current)return
      viewer.current=next;epoch.current++;clearDraft();setLoading(Boolean(next))
      if(reloadTimer!==undefined)window.clearTimeout(reloadTimer)
      // Avoid Supabase auth callbacks waiting on another auth operation.
      reloadTimer=next?window.setTimeout(()=>void load(),0):undefined
    })
    return()=>{active=false;epoch.current++;subscription.unsubscribe();if(reloadTimer!==undefined)window.clearTimeout(reloadTimer);if(noticeTimer.current!==undefined)window.clearTimeout(noticeTimer.current)}
  },[supabase])

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase||!user||!ready||viewer.current!==user.id||busy)return
    const request=epoch.current,ownerId=user.id
    const cleanDisplay=displayName.trim()
    const cleanBio=bio.trim()
    if(cleanDisplay.length>120)return setError('O nome de exibição deve ter no máximo 120 caracteres.')
    if(cleanBio.length>4000)return setError('A bio deve ter no máximo 4.000 caracteres.')
    const fandoms=Array.from(new Set(favoriteFandoms.split(',').map(item=>item.trim()).filter(Boolean))).slice(0,12)

    setBusy(true);setError('');setMessage('')
    const current=(await supabase.auth.getUser().catch(()=>({data:{user:null}}))).data.user
    if(request!==epoch.current||viewer.current!==ownerId)return
    if(current?.id!==ownerId){setBusy(false);setReady(false);setError('Sua sessão mudou. Recarregue o perfil antes de salvar.');return}
    const {error:updateError}=await supabase.rpc('update_profile_v2',{
      next_display_name:cleanDisplay,
      next_bio:cleanBio,
      next_avatar_url:avatarUrl.trim()||null,
      next_banner_url:bannerUrl.trim()||null,
      next_website_url:websiteUrl.trim()||null,
      next_location:location.trim()||null,
      next_favorite_fandoms:fandoms,
      next_featured_work:featuredWorkId||null,
    })
    if(request!==epoch.current||viewer.current!==ownerId)return
    setBusy(false)
    if(updateError){
      const copy=updateError.message.includes('INVALID_')?'Confira se os links começam com http:// ou https://.':updateError.message
      setError(copy||'Não foi possível salvar o perfil.')
      return
    }
    setMessage('Perfil atualizado.')
    if(noticeTimer.current!==undefined)window.clearTimeout(noticeTimer.current)
    noticeTimer.current=window.setTimeout(()=>{if(request===epoch.current)setMessage('')},2500)
  }

  if(loading)return <><NovaHeader title={t("Perfil")}/><main className="settings-page"><div className="studio-loading"><span/><h1>{t("Carregando perfil…")}</h1></div></main></>
  if(!user)return <><NovaHeader title={t("Perfil")}/><main className="settings-page"><div className="studio-gate"><span>◎</span><h1>{t("Entre para editar seu perfil.")}</h1><Link className="primary-button" href="/explore?auth=login&return=/settings/profile">{t("Entrar")}</Link></div></main></>

  if(!ready)return <><NovaHeader title={t("Perfil")}/><main className="settings-page"><div className="studio-gate"><span>◎</span><h1>{error||'Perfil indisponível.'}</h1><p>{t("Seus dados foram preservados. Tente novamente antes de editar.")}</p><button type="button" className="primary-button" onClick={()=>window.location.reload()}>{t("Tentar novamente")}</button></div></main></>

  const previewLetter=(displayName||username||'U').slice(0,1).toUpperCase()

  return <>
    <NovaHeader title={t("Perfil")}/>
    <main className="settings-page profile-settings-v47 nova-profile-settings-polished">
      <section className="settings-head"><div><p className="eyebrow">{t("Perfil 2.0")}</p><h1>{t("Seu espaço no Archive Nova")}</h1><p>{t("Personalize sua identidade sem transformar o arquivo em uma disputa por números.")}</p></div><Link className="secondary-button" href={'/users/'+encodeURIComponent(username)}>{t("Ver perfil público ↗")}</Link></section>

      <form className="profile-settings-grid-v47" onSubmit={submit}>
        {profileV2?<aside className="profile-settings-preview-v47">
          <div className="profile-settings-banner-v47" style={safeBanner?{backgroundImage:'linear-gradient(180deg,transparent,rgba(0,0,0,.22)),url("'+safeBanner.replaceAll('"','%22')+'")'}:undefined}/>
          <div className="profile-settings-avatar-v47">{safeAvatar?<img src={safeAvatar} alt="Prévia do avatar" decoding="async" referrerPolicy="no-referrer"/>:<span>{previewLetter}</span>}<i>✦</i></div>
          <p className="eyebrow preview-label">{t("Prévia do perfil")}</p><strong>{displayName||username}</strong><small>@{username}</small>
          {location?<p><NovaIcon name="user" size={14}/> {location}</p>:null}
          {safeWebsite?<a href={safeWebsite} target="_blank" rel="noreferrer noopener"><NovaIcon name="external" size={14}/>{' '}{t("Site")}</a>:null}
        </aside>:null}

        <section className="settings-card profile-settings-fields-v47">
          <div className="settings-form-fields"><h2 className="profile-settings-heading">{t("Identidade pública")}</h2>
            <div className={profileV2?'profile-settings-row-v47':''}>
              <label>{t("Nome de exibição")}<input value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={120} placeholder={username}/><small>{t("Seu nome de usuário continua sendo")} @{username}.</small></label>
              {profileV2?<label>{t("Localização opcional")}<input value={location} onChange={e=>setLocation(e.target.value)} maxLength={120} placeholder="Ex.: Brasil"/></label>:null}
            </div>

            <label>Bio<textarea value={bio} onChange={e=>setBio(e.target.value)} rows={7} maxLength={4000} placeholder="Conte sobre você, seus fandoms e o que gosta de escrever…"/><small>{bio.length}/4000</small></label>

            {profileV2?<><h2 className="profile-settings-heading">{t("Imagens e presença")}</h2><div className="profile-settings-row-v47">
              <label>{t("Avatar por URL")}<input type="url" value={avatarUrl} onChange={e=>setAvatarUrl(e.target.value)} placeholder="https://…"/><small>{t("Imagem quadrada funciona melhor.")}</small></label>
              <label>{t("Banner por URL")}<input type="url" value={bannerUrl} onChange={e=>setBannerUrl(e.target.value)} placeholder="https://…"/><small>{t("Imagem horizontal para o topo do perfil.")}</small></label>
            </div>

            {PROFILE_MEDIA_ENABLED?<section aria-label="Imagens do perfil"><p>{t("Imagens enviadas têm prioridade sobre os links acima. Remover um envio permite o link anterior se não houver restrição de moderação.")}</p><div className="profile-settings-row-v47"><ProfileMediaUpload id={user.id} kind="avatar" media={media.avatar} onChange={item=>update('avatar',item)}/><ProfileMediaUpload id={user.id} kind="banner" media={media.banner} onChange={item=>update('banner',item)}/></div></section>:null}
            <label>{t("Site / portfólio")}<input type="url" value={websiteUrl} onChange={e=>setWebsiteUrl(e.target.value)} placeholder="https://…"/></label>
            <label>{t("Fandoms favoritos")}<input value={favoriteFandoms} onChange={e=>setFavoriteFandoms(e.target.value)} placeholder={t("Archive Nova, Fantasia, Ficção científica")}/><small>{t("Separe por vírgulas. Até 12 itens; você escolhe se quer mostrar isso publicamente.")}</small></label>

            <label>{t("Obra destacada")}<select value={featuredWorkId} onChange={e=>setFeaturedWorkId(e.target.value)}><option value="">{t("Nenhuma obra destacada")}</option>{works.map(work=><option key={work.id} value={work.id}>{work.title} · {work.status}</option>)}</select><small>{t("Aparece em destaque no topo do seu perfil quando a obra estiver pública.")}</small></label></>:null}

            {error?<div className="studio-alert error">{translateKnownMessage(error)}</div>:null}
            {message?<div className="studio-alert success">{translateKnownMessage(message)}</div>:null}
            <div className="settings-actions"><Link className="ghost-button" href="/dashboard">{t("Cancelar")}</Link><button className="primary-button large" disabled={busy}>{busy?t("Salvando…"):t("Salvar perfil")}</button></div>
          </div>
        </section>
      </form>
      {privacyRequestsEnabled?<section className="settings-card" style={{marginTop:20}}><h2>{t("Privacidade da conta")}</h2><p>{t("Consulte e gerencie as solicitações sobre seus dados pessoais.")}</p><Link className="secondary-button" href="/settings/privacy">{t("Gerenciar solicitações")}</Link></section>:null}
    </main>
  </>
}
