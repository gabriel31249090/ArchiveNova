'use client'
import {useUiLocale} from '@/components/shared/ui-locale'
import type {UiMessage} from '@/lib/ui-dictionary'
export function ClassicLabel({message}:{message:UiMessage}){const {t}=useUiLocale();return <>{t(message)}</>}
export function ClassicChapterLabel({number,total}:{number:number;total?:number}){const {t,locale}=useUiLocale();const fmt=new Intl.NumberFormat(locale);return <>{t('Capítulo')} {fmt.format(number)}{total!=null?' '+t('de')+' '+fmt.format(total):''}</>}
export function ClassicWordCount({count}:{count:number}){const {t,locale}=useUiLocale();return <>{new Intl.NumberFormat(locale).format(count)} {t('palavras')}</>}
