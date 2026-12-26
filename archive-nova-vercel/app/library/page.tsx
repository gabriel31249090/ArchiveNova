import '../nova-profile-library-polish.css'
import type { Metadata } from 'next'
import { LibraryPage } from '@/components/library/library-page'

export const metadata: Metadata = {
  title: 'My library',
  robots: { index:false, follow:false },
}

export default function Page() {
  return <LibraryPage />
}
