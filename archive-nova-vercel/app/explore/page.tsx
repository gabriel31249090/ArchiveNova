import type { Metadata } from 'next'
import { Suspense } from 'react'
import { UiLanguageSwitch, UiText } from '@/components/shared/ui-locale'
import '../novadrop-v47.css'
import '../nova-discovery-polish.css'
import { ExploreEntry } from '@/components/explore/explore-entry'

export const metadata: Metadata = {
  title: 'Explore stories',
  description: 'Discover fanfiction and stories by work, author, fandom, tags, rating, status and length on Archive Nova.',
  alternates: { canonical: '/explore' },
  openGraph: {
    title: 'Explore stories | Archive Nova',
    description: 'Advanced search, instant suggestions and transparent filters to find your next read.',
    url: '/explore',
  },
}

export default function ExplorePage(){
  return <Suspense fallback={<main className="auth-route-loading"><UiLanguageSwitch/><span>✦</span><h1><UiText message="Abrindo o arquivo…"/></h1></main>}><ExploreEntry/></Suspense>
}
