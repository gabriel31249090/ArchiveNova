'use client'
import {useEffect} from 'react'
import {applyAppearance,subscribeAppearance} from '@/lib/nova-appearance'
/** Preserve existing light/dark choices and apply optional local preferences on every route. */
export function SiteTheme(){
 useEffect(()=>{const apply=()=>applyAppearance();apply();return subscribeAppearance(apply)},[])
 return null
}
