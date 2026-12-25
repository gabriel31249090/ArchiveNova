import type {Metadata} from 'next'
import {notFound} from 'next/navigation'
import {BLOCK_MANAGEMENT_ENABLED} from '@/lib/nova-block-management'
import {BlockManagement} from './block-management'
import '../../novadrop-v47-shared.css'
import './blocks.css'
export const dynamic='force-dynamic'
export const metadata:Metadata={title:'Pessoas bloqueadas',robots:{index:false,follow:false}}
export default function BlocksPage(){
 if(!BLOCK_MANAGEMENT_ENABLED)notFound()
 return <BlockManagement/>
}
