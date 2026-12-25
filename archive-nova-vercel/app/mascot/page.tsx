import type {Metadata} from 'next'
import {notFound} from 'next/navigation'
import {NovaHeader} from '@/components/shared/nova-header'
import {NovaMascotViewer} from '@/components/mascot/nova-mascot-viewer'
export const metadata:Metadata={title:'Archive Nova mascot',description:'Meet the little guardian of stories.',robots:{index:false,follow:true}}
export default function MascotPage(){
 if(process.env.NEXT_PUBLIC_NOVA_MASCOT_PREVIEW!=='true')notFound()
 return <><NovaHeader title="Mascote"/><NovaMascotViewer/></>
}
