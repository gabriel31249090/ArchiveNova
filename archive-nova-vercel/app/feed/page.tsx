import '../nova-community-polish.css'
import type { Metadata } from 'next'
import { DiscoveryFeed } from '@/components/feed/discovery-feed'
import './feed.css'

export const metadata: Metadata = {
  title: 'Your feed',
  description: 'Transparent story recommendations on Archive Nova.',
  robots: { index: false, follow: true },
}

export default function FeedPage() {
  return <DiscoveryFeed />
}
