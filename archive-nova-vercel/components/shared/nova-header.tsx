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
import { NovaWordmark } from '@/components/shared/nova-context-visitor'

type MiniProfile = { username: string; display_name: string | null; role?: string }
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
      if(currentId===id){setUser(nextUser);return}
      currentId=id;request?.abort();request=null
      setUser(nextUser);setProfile(null);setUnread(0)
      if(!id)return
      const controller=new AbortController();request=controller
      queueMicrotask(()=>{
        if(!active||controller.signal.aborted)return
        void Promise.all([
          client.from('profiles').select('username,display_name,role').eq('id',id).abortSignal(controller.signal).maybeSingle(),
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
    const first=++epoch
    void getVerifiedBrowserUser(client).then(({data})=>{if(first===epoch)receive(data.user||null)}).catch(()=>{if(first===epoch)receive(null)})
    const {data:{subscription}}=client.auth.onAuthStateChange((event,session)=>{
      if(event==='INITIAL_SESSION')return
      ++epoch;receive(session?.user||null)
    })
    return()=>{active=false;++epoch;request?.abort();publicSettings.abort();subscription.unsubscribe()}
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

  const returnPath = pathname || '/'
  const profileHref = profile ? `/users/${encodeURIComponent(profile.username)}` : '/explore'

  return (
    <>
      <header className="nova-header" data-menu-open={menuOpen} data-signed-in={Boolean(user)}>
        <Link prefetch={false} className="nova-header-brand" href="/" aria-label={t("Archive Nova — página inicial")}>
          <span className="nova-brand-spark" aria-hidden="true">✦</span>
          <strong><NovaWordmark paused={menuOpen} disabled={Boolean(pathname?.startsWith('/works/')||pathname?.startsWith('/write')||pathname?.startsWith('/cover-studio'))}/></strong>
        </Link>
        {title ? <div className="nova-header-context">{title}</div> : null}
        <nav ref={navigation.panelRef} tabIndex={-1} id="nova-header-navigation" className={`nova-header-nav ${menuOpen ? 'open' : ''}`} aria-label={t("Navegação")}>
          <Link prefetch={false} href="/explore" onClick={() => {if(menuOpen)navigation.close()}}>{t("Explorar")}</Link>
          <Link prefetch={false} href="/feed" onClick={() => {if(menuOpen)navigation.close()}}>Feed</Link>
          <Link prefetch={false} href="/posts" onClick={() => {if(menuOpen)navigation.close()}}>Posts</Link>
          <Link prefetch={false} href="/classics" onClick={() => {if(menuOpen)navigation.close()}}>Classics</Link>
          {user ? <Link prefetch={false} href="/library" onClick={() => {if(menuOpen)navigation.close()}}>{t("Biblioteca")}</Link> : null}
          {user ? <Link prefetch={false} href="/collaboration" onClick={() => {if(menuOpen)navigation.close()}}>{t("Colaboração")}</Link> : null}
          {user ? <Link prefetch={false} href="/dashboard" onClick={() => {if(menuOpen)navigation.close()}}>Studio</Link> : null}
          {user ? <Link prefetch={false} className="nova-notification-link" href="/notifications" onClick={() => {if(menuOpen)navigation.close()}}>{t("Notificações")}{unread > 0 ? <b>{unread > 99 ? '99+' : unread}</b> : null}</Link> : null}
          {profile?.role === 'ADMIN' ? <Link prefetch={false} href="/admin" onClick={() => {if(menuOpen)navigation.close()}}>Admin Center</Link> : null}
          {profile?.role === 'MODERATOR' || profile?.role === 'ADMIN' ? <Link prefetch={false} href="/moderation" onClick={() => {if(menuOpen)navigation.close()}}>{t("Moderação")}</Link> : null}
          <Link prefetch={false} href="/faq" onClick={() => {if(menuOpen)navigation.close()}}>FAQ</Link>
          <NovaCompanionNavLink path={pathname} onClick={() => {if(menuOpen)navigation.close()}} />
          <Link prefetch={false} href="/settings/appearance" onClick={() => {if(menuOpen)navigation.close()}}>{t("Aparência")}</Link>
          {user&&BLOCK_MANAGEMENT_ENABLED?<Link prefetch={false} href="/settings/blocks" onClick={()=>setMenuOpen(false)}>{t("Bloqueios")}</Link>:null}
          {user ? <Link prefetch={false} href="/sac" onClick={() => {if(menuOpen)navigation.close()}}>SAC</Link> : null}
          {user ? <Link prefetch={false} href={profileHref} onClick={() => {if(menuOpen)navigation.close()}}>{t("Perfil")}</Link> : null}
        </nav>
        <div className="nova-header-actions"><UiLanguageSwitch/>
          {user ? (
            <>
              {profile?.role === 'ADMIN' ? <Link prefetch={false} className="nova-role-chip admin" href="/admin" title={t("Administrador do Archive Nova")}>✦ ADM</Link> : profile?.role === 'MODERATOR' ? <Link prefetch={false} className="nova-role-chip moderator" href="/moderation" title={t("Moderador do Archive Nova")}>MOD</Link> : null}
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
