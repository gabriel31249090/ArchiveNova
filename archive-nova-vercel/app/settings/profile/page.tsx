import '../../nova-profile-library-polish.css'
import type { Metadata } from 'next'
import { ProfileSettings } from '@/components/profile/profile-settings'
import '../../novadrop-v47-shared.css'
export const metadata: Metadata = { title: 'Profile settings', robots: { index: false, follow: false } }
export default function ProfileSettingsPage() { return <ProfileSettings privacyRequestsEnabled={process.env.NOVA_PRIVACY_REQUESTS_ENABLED==='true'} /> }
