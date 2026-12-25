import type { Metadata } from 'next'
import { CollaborationStudio } from '@/components/collaboration/collaboration-studio'
import './collaboration-studio.css'
export const metadata:Metadata={title:'Colaboração',robots:{index:false,follow:false}}
export default function Page(){return <CollaborationStudio/>}
