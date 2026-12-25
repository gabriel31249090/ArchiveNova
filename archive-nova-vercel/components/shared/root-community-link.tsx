'use client'

import { useUiLocale } from '@/components/shared/ui-locale'

import { NovaIcon } from '@/components/ui/nova-icon'

export const ROOT_COMMUNITY_URL = 'https://rootapp.gg/ADNQAZLMigqxWBVOItKl-g'

/** Official community invitation; ordinary external navigation, no third-party embed. */
export function RootCommunityLink({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { t } = useUiLocale()
  const label = compact ? t('Comunidade no Root') : t('Entre para o nosso servidor do Root')
  return (
    <a className={className} href={ROOT_COMMUNITY_URL} target="_blank" rel="noopener noreferrer" aria-label={label + ' ' + t('(abre em nova aba)')}>
      {label} <NovaIcon name="external" size={15} />
    </a>
  )
}
