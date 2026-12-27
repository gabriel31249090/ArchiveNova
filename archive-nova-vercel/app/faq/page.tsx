import '../nova-help-polish.css'
import '../nova-faq-admin.css'
import type { Metadata } from 'next'
import { FAQPage } from '@/components/faq/faq-page'

export const metadata: Metadata = {
  title: 'Frequently asked questions',
  description: 'Answers about accounts, writing, publishing, community, support, collaboration and advertising on Archive Nova.',
  alternates: { canonical: '/faq' },
}

export default function Page() {
  return <FAQPage />
}
