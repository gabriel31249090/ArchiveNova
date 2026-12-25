import type {Metadata} from 'next'
import {NovaAppearanceSettings} from './appearance-settings'
export const metadata:Metadata={title:'Aparência e personalização',robots:{index:false,follow:false}}
export default function Page(){return <NovaAppearanceSettings/>}
