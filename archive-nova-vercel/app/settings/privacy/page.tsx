import type {Metadata} from 'next'
import {notFound} from 'next/navigation'
import {PrivacyRequest} from './privacy-request'
import '../../novadrop-v47-shared.css'
export const dynamic='force-dynamic'
export const metadata:Metadata={title:'Privacidade da conta',robots:{index:false,follow:false}}
export default function PrivacyPage(){
  if(process.env.NOVA_PRIVACY_REQUESTS_ENABLED!=='true')notFound()
  return <PrivacyRequest/>
}
