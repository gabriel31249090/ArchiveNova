import type {Metadata} from 'next'
import {notFound} from 'next/navigation'
import {NovaHeader} from '@/components/shared/nova-header'
import {NovaMascotViewer} from '@/components/mascot/nova-mascot-viewer'
export const metadata:Metadata={title:'Mascote do Archive Nova',description:'Conheça o pequeno guardião de histórias.',robots:{index:false,follow:true}}
export default function MascotPage(){
 if(process.env.NEXT_PUBLIC_NOVA_MASCOT_PREVIEW!=='true')notFound()
 return <><NovaHeader title="Mascote"/><NovaMascotViewer/></>
}
