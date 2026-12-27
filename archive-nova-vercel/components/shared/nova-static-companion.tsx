'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import Link from 'next/link'

// A static, optional companion; this module never imports a model or animation player.
export const NOVA_COMPANION_ENABLED = process.env.NEXT_PUBLIC_NOVA_MASCOT_PREVIEW === 'true'
const poses: Record<string, string> = {
  '/home': 'wave', '/explore': 'recommend', '/feed': 'wave', '/posts': 'wave',
  '/classics': 'read-context', '/library': 'read-context', '/sac': 'paper-note',
  '/support': 'bow', '/advertise': 'paper-note'
}

export function NovaCompanionPoster({ pose, className }: { pose: string; className?: string }) {
  return <img className={className} src={'/nova-mascot/visit-' + pose + '-poster.webp'} width={224} height={224} alt="" loading="lazy" decoding="async" />
}

export function NovaCompanionNavLink({ path, sidebar = false, onClick }: { path?: string | null; sidebar?: boolean; onClick?: () => void }) {
  const { t } = useUiLocale()
  const pose = path && poses[path]
  if (!NOVA_COMPANION_ENABLED || !pose) return null
  return <Link prefetch={false} href="/mascot" className={sidebar ? 'nav-item nova-companion-link' : 'nova-companion-link'} aria-label={t("Conhecer Nova, o mascote")} onClick={onClick}>
    {/* NovaCare already has the contextual guide; keep the gallery link without duplicating its portrait. */}
    {path!=='/sac'?<span aria-hidden="true"><NovaCompanionPoster pose={pose} /></span>:null} Nova
  </Link>
}
