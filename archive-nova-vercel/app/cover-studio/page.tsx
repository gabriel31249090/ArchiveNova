import type { Metadata } from 'next'
import { CoverStudio } from '@/components/cover/cover-studio'

export const metadata:Metadata={title:'Nova Cover Studio',description:'Create high-resolution front covers, spines and back covers.',robots:{index:false,follow:false}}
export default async function Page({searchParams}:{searchParams:Promise<{work?:string}>}){const {work}=await searchParams;return <CoverStudio workId={process.env.NOVA_WORK_COVERS_ENABLED==='true'&&typeof work==='string'&&/^[0-9a-f-]{36}$/.test(work)?work:undefined}/>}
