import type { Metadata } from 'next'
import { NotificationSettings } from '@/components/notifications/notification-settings'
import './notification-preferences.css'
import '../../nova-notifications-polish.css'
export const metadata:Metadata={title:'Preferências de notificações',robots:{index:false,follow:false}}
export default function Page(){return <NotificationSettings/>}
