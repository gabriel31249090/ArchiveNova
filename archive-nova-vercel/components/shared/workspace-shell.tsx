'use client'

import { useUiLocale, UiLanguageSwitch } from '@/components/shared/ui-locale'

import Link from 'next/link'
import {readThemeMode,resolvedTheme,saveThemeMode,subscribeAppearance} from '@/lib/nova-appearance'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { createClient, getVerifiedBrowserUser } from '@/lib/supabase/client'
import { useNavigationDisclosure } from '@/hooks/use-navigation-disclosure'
import { NovaIcon } from '@/components/ui/nova-icon'
import { NovaCompanionNavLink } from '@/components/shared/nova-static-companion'
import { BLOCK_MANAGEMENT_ENABLED } from '@/lib/nova-block-management'
import { staffNavigationRole } from '@/lib/nova-staff-navigation'
import '@/app/nova-navigation-polish.css'
import { NovaWordmark } from '@/components/shared/nova-context-visitor'

type FandomLink = { id:string; name:string; slug:string }

export function WorkspaceShell({
  active,
  fandoms = [],
  topbar,
  children,
}:{
  active:'home'|'explore'
  fandoms?:FandomLink[]
  topbar?:ReactNode
  children:ReactNode
}){
  const { t } = useUiLocale()
  const configured=Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase=useMemo(()=>configured?createClient():null,[configured])
  const [sidebarOpen,setSidebarOpen]=useState(false)
  const sidebar=useNavigationDisclosure(sidebarOpen,setSidebarOpen)
  const [theme,setTheme]=useState<'light'|'dark'>('light')
  const [profile,setProfile]=useState<{username:string;display_name:string|null;role?:string;status?:string}|null>(null)

  useEffect(()=>{
    const sync=()=>setTheme(resolvedTheme(readThemeMode()));sync();return subscribeAppearance(sync)
  },[])

  useEffect(()=>{
    if(!supabase)return
    let active=true,epoch=0,currentId:string|null|undefined,request:AbortController|null=null
    function receive(id:string|null){
      if(!active)return
      currentId=id;request?.abort();request=null;setProfile(null)
      if(!id)return
      const controller=new AbortController();request=controller
      // Auth callbacks must return synchronously, not await SDK operations.
      queueMicrotask(()=>{
        if(!active||controller.signal.aborted)return
        void supabase!.from('profiles').select('username,display_name,role,status').eq('id',id).abortSignal(controller.signal).maybeSingle().then(({data:row,error})=>{
          if(active&&!controller.signal.aborted&&currentId===id&&!error&&row)setProfile({username:String(row.username||''),display_name:row.display_name?String(row.display_name):null,role:row.role,status:row.status})
        })
      })
    }
    function refresh(expectedId?:string|null){
      if(!active)return
      const pending=++epoch
      request?.abort();request=null;setProfile(null)
      if(expectedId===null){receive(null);return}
      // Verify once before displaying the authenticated profile's navigation.
      queueMicrotask(()=>{
        if(!active||pending!==epoch)return
        void getVerifiedBrowserUser(supabase!).then(({data,error})=>{
          if(active&&pending===epoch)receive(!error&&data.user&&(!expectedId||data.user.id===expectedId)?data.user.id:null)
        }).catch(()=>{if(active&&pending===epoch)receive(null)})
      })
    }
    refresh()
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='INITIAL_SESSION')return
      refresh(session?.user.id||null)
    })
    const focus=()=>{if(currentId)refresh(currentId)}
    window.addEventListener('focus',focus)
    return()=>{active=false;++epoch;request?.abort();subscription.unsubscribe();window.removeEventListener('focus',focus)}
  },[supabase])

  const staffRole=staffNavigationRole(profile)

  function toggleTheme(){
    const next=theme==='dark'?'light':'dark'
    setTheme(next)
    saveThemeMode(next)
  }

  return <>
    <div className="app-shell novadrop-shell">
      <aside ref={sidebar.panelRef} id="nova-sidebar-navigation" className={`sidebar ${sidebarOpen?'open':''}`} aria-label={t("Navegação principal")}>
        <button type="button" className="icon-button nova-sidebar-close" data-nova-menu-initial-focus aria-label={t("Fechar navegação")} onClick={sidebar.close}>×</button>
        <Link prefetch={false} className="brand brand-link" href="/" aria-label={t("Archive Nova histórias, bem organizadas — início")}>
          <div className="brand-mark" aria-hidden="true">✦</div>
          <div><strong><NovaWordmark/></strong>{' '}<span>{t("histórias, bem organizadas")}</span></div>
        </Link>

        <nav className="nav-stack" onClick={event=>{if(sidebarOpen&&(event.target as HTMLElement).closest('a[href]'))sidebar.close()}}>
          <section className="nova-menu-group" aria-label={t("Descobrir")}>
            <p className="nova-nav-group-label">{t("Descobrir")}</p>
            <Link prefetch={false} className={`nav-item ${active==='home'?'active':''}`} aria-current={active==='home'?'page':undefined} href="/home"><span><NovaIcon name="archive" size={18}/></span>{t("Início")}</Link>
            <Link prefetch={false} className={`nav-item ${active==='explore'?'active':''}`} aria-current={active==='explore'?'page':undefined} href="/explore"><span><NovaIcon name="search" size={18}/></span>{t("Explorar")}</Link>
            <Link prefetch={false} className="nav-item" href="/feed"><span><NovaIcon name="feed" size={18}/></span> Feed</Link>
            <Link prefetch={false} className="nav-item" href="/posts"><span><NovaIcon name="posts" size={18}/></span> Posts</Link>
            <Link prefetch={false} className="nav-item" href="/classics"><span><NovaIcon name="book" size={18}/></span>{t("Clássicos")}</Link>
          </section>
          <section className="nova-menu-group" aria-label={t("Minha biblioteca")}>
            <p className="nova-nav-group-label">{t("Minha biblioteca")}</p>
            <Link prefetch={false} className="nav-item" href="/library"><span><NovaIcon name="book" size={18}/></span>{t("Minha biblioteca")}</Link>
          </section>
          <section className="nova-menu-group" aria-label={t("Criar")}>
            <p className="nova-nav-group-label">{t("Criar")}</p>
            <Link prefetch={false} className="nav-item" href="/write"><span><NovaIcon name="write" size={18}/></span>{t("Escrever")}</Link>
            <Link prefetch={false} className="nav-item" href="/dashboard"><span><NovaIcon name="studio" size={18}/></span> Creator Studio</Link>
            {profile?<Link prefetch={false} className="nav-item" href="/collaboration"><span><NovaIcon name="branch" size={18}/></span>{t("Colaboração")}</Link>:null}
          </section>
          <section className="nova-menu-group" aria-label={t("Minha conta")}>
            <p className="nova-nav-group-label">{t("Minha conta")}</p>
            <Link prefetch={false} className="nav-item" href="/notifications"><span><NovaIcon name="bell" size={18}/></span>{t("Notificações")}</Link>
            {profile?<Link prefetch={false} className="nav-item" href="/settings/profile"><span><NovaIcon name="settings" size={18}/></span>{t("Editar perfil")}</Link>:null}
            {profile&&BLOCK_MANAGEMENT_ENABLED?<Link prefetch={false} className="nav-item" href="/settings/blocks"><span><NovaIcon name="shield" size={18}/></span>{t("Bloqueios")}</Link>:null}
          </section>
          <section className="nova-menu-group" aria-label={t("Ajuda")}>
            <p className="nova-nav-group-label">{t("Ajuda")}</p>
            <Link prefetch={false} className="nav-item" href="/faq"><span><NovaIcon name="help" size={18}/></span> FAQ</Link>
            {profile?<Link prefetch={false} className="nav-item" href="/sac"><span><NovaIcon name="help" size={18}/></span>NovaCare</Link>:null}
            <NovaCompanionNavLink path={active==='home'?'/home':'/explore'} sidebar />
          </section>
          {staffRole?<section className="nova-menu-group nova-staff-nav-group" aria-label={t("Equipe")}>
            <p className="nova-nav-group-label">{t("Equipe")}</p>
            <Link prefetch={false} className="nav-item" href="/moderation"><span><NovaIcon name="shield" size={18}/></span>{t("Moderação")}</Link>
            <Link prefetch={false} className="nav-item" href="/sac/staff"><span><NovaIcon name="help" size={18}/></span>NovaCare Staff</Link>
          </section>:null}
          {staffRole==='ADMIN'?<section className="nova-menu-group nova-staff-nav-group" aria-label={t("Administração")}>
            <p className="nova-nav-group-label">{t("Administração")}</p>
            <Link prefetch={false} className="nav-item" href="/admin"><span><NovaIcon name="settings" size={18}/></span>Admin Center</Link>
            <Link prefetch={false} className="nav-item" href="/admin/ads"><span><NovaIcon name="flag" size={18}/></span>{t("Nova Partners · Publicidade")}</Link>
          </section>:null}
        </nav>

        <div className="sidebar-section">
          <p className="eyebrow">{t("Fandoms ativos")}</p>
          <div className="dynamic-links">
            {fandoms.slice(0,6).map(fandom=><Link prefetch={false} className="mini-link" key={fandom.id} href={`/fandoms/${encodeURIComponent(fandom.slug)}`}>{fandom.name}</Link>)}
            {!fandoms.length?<span className="muted-small">{t("O arquivo está carregando…")}</span>:null}
          </div>
        </div>

        <div className="sidebar-bottom">
          <button className="theme-toggle" type="button" onClick={toggleTheme} aria-label={theme==='dark'?t("Tema claro"):t("Tema escuro")}>
            <span>{theme==='dark'?<NovaIcon name="sun" size={18}/>:<NovaIcon name="moon" size={18}/>}</span>
            <span>{theme==='dark'?t("Tema claro"):t("Tema escuro")}</span>
          </button>
          <Link prefetch={false} className="theme-toggle nova-appearance-link" href="/settings/appearance"><span aria-hidden="true">✦</span>{t("Aparência")}</Link>
          {profile?
            <Link prefetch={false} className="profile-mini profile-button" aria-label={`${profile.display_name||profile.username} @${profile.username}`} href={`/users/${encodeURIComponent(profile.username)}`}>
              <div className="avatar" aria-hidden="true" data-profile-decoration={profile.username.slice(0,1).toUpperCase()}/>
              <div><strong>{profile.display_name||profile.username}</strong>{' '}<span>@{profile.username}</span></div>
              <span aria-hidden="true" data-profile-decoration="•••"/>
            </Link>
          :
            <Link prefetch={false} className="profile-mini profile-button" aria-label={t("Entrar ou criar uma conta")} href="/explore?auth=login">
              <div className="avatar" aria-hidden="true" data-profile-decoration="?"/>
              <div><strong>{t("Entrar")}</strong>{' '}<span>{t("ou criar uma conta")}</span></div>
              <span aria-hidden="true" data-profile-decoration="→"/>
            </Link>
          }
        </div>
      </aside>

      <main className="main" id="main">
        <header className="topbar novadrop-topbar nova-discovery-topbar">
          <button ref={sidebar.triggerRef} className="icon-button menu-button" type="button" aria-controls="nova-sidebar-navigation" aria-expanded={sidebarOpen} onClick={()=>setSidebarOpen(v=>!v)} aria-label={sidebarOpen?t("Fechar menu"):t("Abrir menu")}><NovaIcon name="menu" size={20}/></button>
          <Link prefetch={false} className="nova-mobile-wordmark" href="/" aria-label={t("Archive Nova — página inicial")}><span aria-hidden="true">✦</span><strong>Archive Nova</strong></Link>
          {topbar||<form className="global-search" action="/explore"><span aria-hidden="true"><NovaIcon name="search" size={18}/></span><input name="q" type="search" placeholder={t("Buscar obras, autores, fandoms ou tags…")} aria-label={t("Buscar obras, autores, fandoms ou tags")} autoComplete="off"/><kbd>Ctrl K</kbd></form>}
          <UiLanguageSwitch/>
          <Link prefetch={false} className="primary-button nova-button-with-icon" href="/write" aria-label={t("Escrever")}><NovaIcon name="write" size={17}/>{' '}{t("Escrever")}</Link>
        </header>
        {children}
      </main>
    </div>
  </>
}
