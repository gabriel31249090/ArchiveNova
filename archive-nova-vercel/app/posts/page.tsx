import '../nova-community-polish.css'
import type { Metadata } from 'next'
import { PostsFeed } from '@/components/community/posts-feed'

export const metadata: Metadata = {
  title: 'Community posts',
  description: 'Follow updates, polls and conversations between readers and writers on Archive Nova.',
  alternates: { canonical: '/posts' },
}

export default function PostsPage() {
  return <PostsFeed />
}
