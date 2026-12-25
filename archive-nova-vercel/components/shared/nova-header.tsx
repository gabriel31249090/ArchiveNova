'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { NovaIcon } from '@/components/ui/nova-icon'
import { NovaWordmark } from '@/components/shared/nova-context-visitor'

type MiniProfile = { username: string; display_name: string | null; role?: string }

export function NovaHeader({ title }: { title?: string }) {
  const pathname = usePathname()
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  const supabase = useMemo(() => configured ? createClient() : null, [configured])
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<MiniProfile | null>(null)
  const [unread, setUnread] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    let active = true

    async function hydrate(nextUser?: User | null) {
      const resolved = nextUser === undefined ? (await client.auth.getUser()).data.user : nextUser
      if (!active) return
      setUser(resolved || null)
      if (!resolved) {
        setProfile(null)
        setUnread(0)
        return
      }
      const [profileResponse, notificationResponse] = await Promise.all([
        client.from('profiles').select('username,display_name,role').eq('id', resolved.id).maybeSingle(),
        client.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null),
      ])
      if (!active) return
      if (profileResponse.data) setProfile(profileResponse.data as MiniProfile)
      setUnread(notificationResponse.count || 0)
    }

    void client.rpc('platform_public_settings').then(({ data }) => {
      if (!active) return
      const settings = (data || {}) as { announcement_enabled?: boolean; announcement_text?: string | null }
      setAnnouncement(settings.announcement_enabled && settings.announcement_text ? String(settings.announcement_text) : '')
    })

    void hydrate()
    const { data } = client.auth.onAuthStateChange((_event, session) => void hydrate(session?.user || null))
    return () => { active = false; data.subscription.unsubscribe() }
  }, [supabase])

  async function signOut() {
    if (!supabase) return
    await supabase.auth.signOut()
    window.location.href = '/'
  }

  const returnPath = pathname || '/'
  const profileHref = profile ? `/users/${encodeURIComponent(profile.username)}` : '/explore'

  return (
    <>
      <header className="nova-header" data-signed-in={Boolean(user)}>
        <Link className="nova-header-brand" href="/" aria-label="Archive Nova — página inicial">
          <span className="nova-brand-spark" aria-hidden="true">✦</span>
          <strong><NovaWordmark paused={menuOpen} disabled={Boolean(pathname?.startsWith('/works/')||pathname?.startsWith('/write')||pathname?.startsWith('/cover-studio'))}/></strong>
        </Link>
        {title ? <div className="nova-header-context">{title}</div> : null}
        <nav id="nova-header-navigation" className={`nova-header-nav ${menuOpen ? 'open' : ''}`} aria-label="Navegação">
          <Link href="/explore" onClick={() => setMenuOpen(false)}>Explorar</Link>
          <Link href="/feed" onClick={() => setMenuOpen(false)}>Feed</Link>
          <Link href="/posts" onClick={() => setMenuOpen(false)}>Posts</Link>
          <Link href="/classics" onClick={() => setMenuOpen(false)}>Classics</Link>
          {user ? <Link href="/library" onClick={() => setMenuOpen(false)}>Biblioteca</Link> : null}
          {user ? <Link href="/collaboration" onClick={() => setMenuOpen(false)}>Colaboração</Link> : null}
          {user ? <Link href="/dashboard" onClick={() => setMenuOpen(false)}>Studio</Link> : null}
          {user ? <Link className="nova-notification-link" href="/notifications" onClick={() => setMenuOpen(false)}>Notificações{unread > 0 ? <b>{unread > 99 ? '99+' : unread}</b> : null}</Link> : null}
          {profile?.role === 'ADMIN' ? <Link href="/admin" onClick={() => setMenuOpen(false)}>Admin Center</Link> : null}
          {profile?.role === 'MODERATOR' || profile?.role === 'ADMIN' ? <Link href="/moderation" onClick={() => setMenuOpen(false)}>Moderação</Link> : null}
          <Link href="/faq" onClick={() => setMenuOpen(false)}>FAQ</Link>
          <Link href="/settings/appearance" onClick={() => setMenuOpen(false)}>Aparência</Link>
          {user ? <Link href="/sac" onClick={() => setMenuOpen(false)}>SAC</Link> : null}
          {user ? <Link href={profileHref} onClick={() => setMenuOpen(false)}>Perfil</Link> : null}
        </nav>
        <div className="nova-header-actions">
          {user ? (
            <>
              {profile?.role === 'ADMIN' ? <Link className="nova-role-chip admin" href="/admin" title="Administrador do Archive Nova">✦ ADM</Link> : profile?.role === 'MODERATOR' ? <Link className="nova-role-chip moderator" href="/moderation" title="Moderador do Archive Nova">MOD</Link> : null}
              <Link className="nova-write-button" href="/write" aria-label="Escrever"><NovaIcon name="write" size={17} />Escrever</Link>
              <button className="nova-account-button" type="button" onClick={signOut} aria-label="Sair da conta" title="Sair da conta">{(profile?.display_name || profile?.username || user.email || 'U').slice(0, 1).toUpperCase()}</button>
            </>
          ) : <Link className="nova-write-button" href={`/explore?auth=login&return=${encodeURIComponent(returnPath)}`} aria-label="Entrar"><NovaIcon name="user" size={17} />Entrar</Link>}
          <button className="nova-menu-button" type="button" aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'} aria-expanded={menuOpen} aria-controls="nova-header-navigation" onClick={() => setMenuOpen((value) => !value)}>
            <NovaIcon name="menu" size={21} />
          </button>
        </div>
      </header>
      {announcement ? <div className="nova-announcement" role="status"><span>✦</span><p>{announcement}</p></div> : null}
      <nav className="nova-mobile-dock" aria-label="Navegação móvel">
        <Link className={pathname === '/feed' ? 'active' : ''} href="/feed"><span><NovaIcon name="feed" size={20} /></span><small>Feed</small></Link>
        <Link className={pathname?.startsWith('/dashboard') ? 'active' : ''} href={user ? '/dashboard' : `/explore?auth=login&return=${encodeURIComponent('/dashboard')}`}><span><NovaIcon name="studio" size={20} /></span><small>Studio</small></Link>
        <Link className="write" href="/write"><span><NovaIcon name="write" size={21} /></span><small>Escrever</small></Link>
        <Link className={pathname?.startsWith('/notifications') ? 'active' : ''} href={user ? '/notifications' : `/explore?auth=login&return=${encodeURIComponent('/notifications')}`}><span><NovaIcon name="bell" size={20} />{unread > 0 ? <i /> : null}</span><small>Alertas</small></Link>
        <Link className={pathname?.startsWith('/users') ? 'active' : ''} href={user ? profileHref : `/explore?auth=login&return=${encodeURIComponent(returnPath)}`}><span><NovaIcon name="user" size={20} /></span><small>Perfil</small></Link>
      </nav>
    </>
  )
}
