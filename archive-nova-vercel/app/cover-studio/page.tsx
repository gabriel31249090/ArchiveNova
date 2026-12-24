import type { Metadata } from 'next'
import { CoverStudio } from '@/components/cover/cover-studio'

export const metadata:Metadata={title:'Nova Cover Studio',description:'Crie capas, lombadas e contracapas em alta resolução.',robots:{index:false,follow:false}}
export default function Page(){return <CoverStudio/>}
