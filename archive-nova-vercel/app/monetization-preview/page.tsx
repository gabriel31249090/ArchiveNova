import type {Metadata} from 'next'
import {notFound} from 'next/navigation'
import {NovaHeader} from '@/components/shared/nova-header'
import {NovaMonetizationPreview} from '@/components/monetization/nova-monetization-preview'
import '../nova-monetization-preview.css'

export const metadata:Metadata={title:'Nova Patron & Partners — laboratório',description:'Prévia de apoio opcional e de uma vitrine literária. Nenhum pagamento disponível.',robots:{index:false,follow:false}}

export default function Page(){
  if(process.env.NEXT_PUBLIC_NOVA_MONETIZATION_PREVIEW!=='true')notFound()
  return <><NovaHeader title="Nova Patron"/><NovaMonetizationPreview/></>
}
