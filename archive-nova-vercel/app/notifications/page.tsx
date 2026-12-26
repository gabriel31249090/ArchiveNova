import type { Metadata } from 'next'
import { NotificationsCenter } from '@/components/notifications/notifications-center'
import '../novadrop-v47-shared.css'
import '../nova-notifications-polish.css'
export const metadata: Metadata = { title: 'Notifications', robots: { index: false, follow: false } }
export default function NotificationsPage() { return <NotificationsCenter /> }
