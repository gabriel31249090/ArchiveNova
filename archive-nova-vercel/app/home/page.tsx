import type { Metadata } from 'next'
import '../novadrop-v47.css'
import '../nova-discovery-polish.css'
import { PersonalizedHome } from '@/components/home/personalized-home'

export const metadata: Metadata = {
  title: 'Home',
  description: 'Your personalized homepage on Archive Nova.',
  robots: { index: false, follow: true },
}

export default function HomePage() {
  return <PersonalizedHome />
}
