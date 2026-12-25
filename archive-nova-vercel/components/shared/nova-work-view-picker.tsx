'use client'
import {useUiLocale} from '@/components/shared/ui-locale'
import {NovaIcon} from '@/components/ui/nova-icon'
export const DISCOVERY_SHELVES_ENABLED=process.env.NEXT_PUBLIC_NOVA_DISCOVERY_SHELVES==='true'
export type NovaWorkView='grid'|'list'|'shelf'
export function NovaWorkViewPicker({value,onChange,listOnly=false}:{value:NovaWorkView;onChange:(view:NovaWorkView)=>void;listOnly?:boolean}){
 const {t}=useUiLocale()
 return <div className="segmented nova-work-view-picker" role="group" aria-label={t("Visualização das obras")}>
  {!listOnly?<button type="button" className={value==='grid'?'active':''} onClick={()=>onChange('grid')} aria-label={t("Grade")} aria-pressed={value==='grid'} title={t("Grade")}><NovaIcon name="grid" size={17}/></button>:null}
  <button type="button" className={value==='list'?'active':''} onClick={()=>onChange('list')} aria-label={t("Lista")} aria-pressed={value==='list'} title={t("Lista")}><NovaIcon name="list" size={17}/></button>
  {DISCOVERY_SHELVES_ENABLED?<button type="button" className={value==='shelf'?'active':''} onClick={()=>onChange('shelf')} aria-label={t("Estante 3D")} aria-pressed={value==='shelf'} title={t("Estante 3D")}><NovaIcon name="book" size={17}/><span className="nova-work-view-label">{t("Estante")}</span></button>:null}
 </div>
}
