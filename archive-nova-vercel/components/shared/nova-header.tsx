'use client'

import { useUiLocale, UiLanguageSwitch } from '@/components/shared/ui-locale'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { createClient, getVerifiedBrowserUser } from '@/lib/supabase/client'
import { BLOCK_MANAGEMENT_ENABLED } from '@/lib/nova-block-management'
import { useNavigationDisclosure } from '@/hooks/use-navigation-disclosure'
import { NovaIcon } from '@/components/ui/nova-icon'
import { NovaCompanionNavLink } from '@/components/shared/nova-static-companion'
import { staffNavigationRole } from '@/lib/nova-staff-navigation'
import '@/app/nova-navigation-polish.css'
import { NovaWordmark } from '@/components/shared/nova-context-visitor'

type MiniProfile = { username: string; display_name: string | null; role?: string; status?: string }
export type NovaHeaderIdentity = { userId: string; name: string }

export function NovaHeader({ title, onIdentity }: { title?: string; onIdentity?: (identity: NovaHeaderIdentity | null) => void }) {
  const { t } = useUiLocale()
  const pathname = usePathname()
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<MiniProfile | null>(null)
  const [unread, setUnread] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const navigation=useNavigationDisclosure(menuOpen,setMenuOpen)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    if (!supabase) return
    const client=supabase
    let active=true,epoch=0,currentId:string|null|undefined,request:AbortController|null=null
    const publicSettings=new AbortController()
    function receive(nextUser:User|null){
      if(!active)return
      const id=nextUser?.id||null
      currentId=id;request?.abort();request=null
      setUser(nextUser);setProfile(null);setUnread(0)
      if(!id)return
      const controller=new AbortController();request=controller
      queueMicrotask(()=>{
        if(!active||controller.signal.aborted)return
        void Promise.all([
          client.from('profiles').select('username,display_name,role,status').eq('id',id).abortSignal(controller.signal).maybeSingle(),
          client.from('notifications').select('id',{count:'exact',head:true}).eq('user_id',id).is('read_at',null).abortSignal(controller.signal),
        ]).then(([profileResponse,notificationResponse])=>{
          if(!active||controller.signal.aborted||currentId!==id)return
          if(!profileResponse.error&&profileResponse.data)setProfile(profileResponse.data as MiniProfile)
          if(!notificationResponse.error)setUnread(notificationResponse.count||0)
        })
      })
    }
    void client.rpc('platform_public_settings').abortSignal(publicSettings.signal).then(({data})=>{
      if(!active||publicSettings.signal.aborted)return
      const settings=(data||{}) as {announcement_enabled?:boolean;announcement_text?:string|null}
      setAnnouncement(settings.announcement_enabled&&settings.announcement_text?String(settings.announcement_text):'')
    })
    function refresh(expectedId?:string|null){
      if(!active)return
      const pending=++epoch
      request?.abort();request=null;setProfile(null);setUnread(0)
      if(expectedId===null){receive(null);return}
      // A callback's session is a hint, not a verified administrator identity.
      if(expectedId!==currentId)setUser(null)
      queueMicrotask(()=>{
        if(!active||pending!==epoch)return
        void getVerifiedBrowserUser(client).then(({data,error})=>{
          if(active&&pending===epoch)receive(!error&&data.user&&(!expectedId||data.user.id===expectedId)?data.user:null)
        }).catch(()=>{if(active&&pending===epoch)receive(null)})
      })
    }
    refresh()
    const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
      if(event==='INITIAL_SESSION')return
      refresh(session?.user.id||null)
    })
    const focus=()=>{if(currentId)refresh(currentId)}
    window.addEventListener('focus',focus)
    return()=>{active=false;++epoch;request?.abort();publicSettings.abort();subscription.unsubscribe();window.removeEventListener('focus',focus)}
  },[supabase])

  // Reuse the header's existing profile read; never start another profile request for a page avatar.
  useEffect(() => {
    if (!onIdentity) return
    onIdentity(user && profile ? { userId: user.id, name: profile.display_name || profile.username } : null)
  }, [user, profile, onIdentity])

  async function signOut() {
    if (!supabase) return
    await supabase.auth.signOut()
    window.location.href = '/'
  }

  const staffRole=staffNavigationRole(profile)
  const returnPath = pathname || '/'
  const profileHref = profile ? `/users/${encodeURIComponent(profile.username)}` : '/explore'

  return (
    <>
      <header className="nova-header" data-menu-open={menuOpen} data-signed-in={Boolean(user)} data-staff-nav={Boolean(staffRole)}>
        <Link prefetch={false} className="nova-header-brand" href="/" aria-label={t("Archive Nova — página inicial")}>
          <span className="nova-brand-spark" aria-hidden="true">✦</span>
          <strong><NovaWordmark paused={menuOpen} disabled={Boolean(pathname?.startsWith('/works/')||pathname?.startsWith('/write')||pathname?.startsWith('/cover-studio'))}/></strong>
        </Link>
        {title ? <div className="nova-header-context">{title}</div> : null}
        <nav ref={navigation.panelRef} tabIndex={-1} id="nova-header-navigation" className={`nova-header-nav nova-organized-navigation ${menuOpen ? 'open' : ''}`} aria-label={t("Navegação")}>
          <div className="nova-menu-heading"><strong>Archive Nova</strong><button type="button" className="nova-menu-close" data-nova-menu-initial-focus onClick={navigation.close} aria-label={t("Fechar menu")}><NovaIcon name="close" size={20}/></button></div>
          <section className="nova-menu-group" aria-label={t("Descobrir")}>
            <p className="nova-nav-group-label">{t("Descobrir")}</p>
            {user?<Link prefetch={false} href="/home" aria-current={pathname==='/home'?'page':undefined} onClick={navigation.close}>{t("Início")}</Link>:null}
            <Link prefetch={false} href="/explore" aria-current={pathname==='/explore'?'page':undefined} onClick={navigation.close}>{t("Explorar")}</Link>
            <Link prefetch={false} href="/feed" aria-current={pathname==='/feed'?'page':undefined} onClick={navigation.close}>Feed</Link>
            <Link prefetch={false} href="/posts" aria-current={pathname==='/posts'?'page':undefined} onClick={navigation.close}>Posts</Link>
            <Link prefetch={false} href="/classics" aria-current={pathname==='/classics'?'page':undefined} onClick={navigation.close}>{t("Clássicos")}</Link>
          </section>
          {user?<section className="nova-menu-group" aria-label={t("Minha biblioteca")}>
            <p className="nova-nav-group-label">{t("Minha biblioteca")}</p>
            <Link prefetch={false} href="/library" aria-current={pathname==='/library'?'page':undefined} onClick={navigation.close}>{t("Minha biblioteca")}</Link>
          </section>:null}
          <section className="nova-menu-group" aria-label={t("Criar")}>
            <p className="nova-nav-group-label">{t("Criar")}</p>
            <Link prefetch={false} href="/write" aria-current={pathname==='/write'?'page':undefined} onClick={navigation.close}>{t("Escrever")}</Link>
            {user?<Link prefetch={false} href="/dashboard" aria-current={pathname==='/dashboard'?'page':undefined} onClick={navigation.close}>Creator Studio</Link>:null}
            {user?<Link prefetch={false} href="/collaboration" aria-current={pathname==='/collaboration'?'page':undefined} onClick={navigation.close}>{t("Colaboração")}</Link>:null}
          </section>
          <section className="nova-menu-group" aria-label={t("Minha conta")}>
            <p className="nova-nav-group-label">{t("Minha conta")}</p>
            {user?<Link prefetch={false} href={profileHref} onClick={navigation.close}>{t("Perfil")}</Link>:null}
            {user?<Link prefetch={false} href="/settings/profile" aria-current={pathname==='/settings/profile'?'page':undefined} onClick={navigation.close}>{t("Editar perfil")}</Link>:null}
            {user?<Link prefetch={false} className="nova-notification-link" href="/notifications" aria-current={pathname==='/notifications'?'page':undefined} onClick={navigation.close}>{t("Notificações")}{unread>0?<b>{unread>99?'99+':unread}</b>:null}</Link>:null}
            <Link prefetch={false} href="/settings/appearance" aria-current={pathname==='/settings/appearance'?'page':undefined} onClick={navigation.close}>{t("Aparência")}</Link>
            {user&&BLOCK_MANAGEMENT_ENABLED?<Link prefetch={false} href="/settings/blocks" aria-current={pathname==='/settings/blocks'?'page':undefined} onClick={navigation.close}>{t("Bloqueios")}</Link>:null}
          </section>
          <section className="nova-menu-group" aria-label={t("Ajuda")}>
            <p className="nova-nav-group-label">{t("Ajuda")}</p>
            <Link prefetch={false} href="/faq" aria-current={pathname==='/faq'?'page':undefined} onClick={navigation.close}>FAQ</Link>
            {user?<Link prefetch={false} href="/sac" aria-current={pathname==='/sac'?'page':undefined} onClick={navigation.close}>SAC · NovaCare</Link>:null}
            <NovaCompanionNavLink path={pathname} onClick={navigation.close} />
          </section>
          {staffRole?<section className="nova-menu-group nova-staff-nav-group" aria-label={t("Equipe")}>
            <p className="nova-nav-group-label">{t("Equipe")}</p>
            <Link prefetch={false} href="/moderation" aria-current={pathname==='/moderation'?'page':undefined} onClick={navigation.close}><NovaIcon name="shield" size={18}/>{t("Moderação")}</Link>
            <Link prefetch={false} href="/sac/staff" aria-current={pathname==='/sac/staff'?'page':undefined} onClick={navigation.close}><NovaIcon name="help" size={18}/>NovaCare Staff</Link>
          </section>:null}
          {staffRole==='ADMIN'?<section className="nova-menu-group nova-staff-nav-group" aria-label={t("Administração")}>
            <p className="nova-nav-group-label">{t("Administração")}</p>
            <Link prefetch={false} href="/admin" aria-current={pathname==='/admin'?'page':undefined} onClick={navigation.close}><NovaIcon name="settings" size={18}/>Admin Center</Link>
            <Link prefetch={false} href="/admin/ads" aria-current={pathname==='/admin/ads'?'page':undefined} onClick={navigation.close}><NovaIcon name="flag" size={18}/>{t("Nova Partners · Publicidade")}</Link>
          </section>:null}
        </nav>
        <div className="nova-header-actions"><UiLanguageSwitch/>
          {user ? (
            <>
              {staffRole === 'ADMIN' ? <Link prefetch={false} className="nova-role-chip admin" href="/admin" title={t("Administrador do Archive Nova")}>✦ ADM</Link> : staffRole === 'MODERATOR' ? <Link prefetch={false} className="nova-role-chip moderator" href="/moderation" title={t("Moderador do Archive Nova")}>MOD</Link> : null}
              <Link prefetch={false} className="nova-write-button" href="/write" aria-label={t("Escrever")}><NovaIcon name="write" size={17} />{t("Escrever")}</Link>
              <button className="nova-account-button" type="button" onClick={signOut} aria-label={t("Sair da conta")} title={t("Sair da conta")}>{(profile?.display_name || profile?.username || user.email || 'U').slice(0, 1).toUpperCase()}</button>
            </>
          ) : <Link prefetch={false} className="nova-write-button" href={`/explore?auth=login&return=${encodeURIComponent(returnPath)}`} aria-label={t("Entrar")}><NovaIcon name="user" size={17} />{t("Entrar")}</Link>}
          <button ref={navigation.triggerRef} className="nova-menu-button" type="button" aria-label={menuOpen ? t("Fechar menu") : t("Abrir menu")} aria-expanded={menuOpen} aria-controls="nova-header-navigation" onClick={() => setMenuOpen((value) => !value)}>
            <NovaIcon name="menu" size={21} />
          </button>
        </div>
      </header>
      {announcement ? <div className="nova-announcement" role="status"><span>✦</span><p>{announcement}</p></div> : null}
      <nav className="nova-mobile-dock" aria-label={t("Navegação móvel")}>
        <Link prefetch={false} className={pathname === '/feed' ? 'active' : ''} href="/feed"><span><NovaIcon name="feed" size={20} /></span><small>Feed</small></Link>
        <Link prefetch={false} className={pathname?.startsWith('/dashboard') ? 'active' : ''} href={user ? '/dashboard' : `/explore?auth=login&return=${encodeURIComponent('/dashboard')}`}><span><NovaIcon name="studio" size={20} /></span><small>Studio</small></Link>
        <Link prefetch={false} className="write" href="/write"><span><NovaIcon name="write" size={21} /></span><small>{t("Escrever")}</small></Link>
        <Link prefetch={false} className={pathname?.startsWith('/notifications') ? 'active' : ''} href={user ? '/notifications' : `/explore?auth=login&return=${encodeURIComponent('/notifications')}`}><span><NovaIcon name="bell" size={20} />{unread > 0 ? <i /> : null}</span><small>{t("Alertas")}</small></Link>
        <Link prefetch={false} className={pathname?.startsWith('/users') ? 'active' : ''} href={user ? profileHref : `/explore?auth=login&return=${encodeURIComponent(returnPath)}`}><span><NovaIcon name="user" size={20} /></span><small>{t("Perfil")}</small></Link>
      </nav>
    </>
  )
}
