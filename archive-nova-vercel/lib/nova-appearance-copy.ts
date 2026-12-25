import {BACKGROUNDS,EFFECTS,FRAMES,PALETTES,type Appearance,type ThemeMode,type Background,readAppearance,readThemeMode,saveAppearance} from '@/lib/nova-appearance'
export const APPEARANCE_COPY_ENABLED=process.env.NEXT_PUBLIC_NOVA_APPEARANCE_COPY==='true'
export type AppearanceCopy=Omit<Appearance,'background'>&{mode:ThemeMode;background:Exclude<Background,'custom'>|null}
export type CopySnapshot={state:'saved'|'empty';revision:number;prefs:AppearanceCopy|null}
export type CopyResult=CopySnapshot|{state:'conflict';revision:number}
const modes=['light','dark','system'] as const
const keys=['mode','palette','background','effects','frame','surprises']
export function parseAppearanceCopy(value:unknown):AppearanceCopy|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null
 const p=value as Record<string,unknown>
 if(Object.keys(p).length!==keys.length||!keys.every(k=>Object.hasOwn(p,k))
 ||!modes.includes(p.mode as ThemeMode)||!PALETTES.includes(p.palette as Appearance['palette'])
 ||!(p.background===null||p.background!=='custom'&&BACKGROUNDS.includes(p.background as Background))
 ||!EFFECTS.includes(p.effects as Appearance['effects'])||!FRAMES.includes(p.frame as Appearance['frame'])||typeof p.surprises!=='boolean')return null
 return {mode:p.mode as ThemeMode,palette:p.palette as Appearance['palette'],background:p.background as AppearanceCopy['background'],effects:p.effects as Appearance['effects'],frame:p.frame as Appearance['frame'],surprises:p.surprises}
}
export function parseCopyResult(value:unknown):CopyResult|null{
 if(!value||typeof value!=='object')return null
 const p=value as Record<string,unknown>
 if(!Number.isSafeInteger(p.revision)||Number(p.revision)<0||Number(p.revision)>2147483647)return null
 if(p.state==='conflict')return {state:'conflict',revision:Number(p.revision)}
 if(p.state==='empty'&&p.prefs===null)return {state:'empty',revision:Number(p.revision),prefs:null}
 const prefs=parseAppearanceCopy(p.prefs)
 if(p.state!=='saved'||!prefs||Number(p.revision)<1)return null
 return {state:'saved',revision:Number(p.revision),prefs}
}
export function copyCurrentAppearance():AppearanceCopy{
 const local=readAppearance()
 return {...local,background:local.background==='custom'?null:local.background,mode:readThemeMode()}
}
export function applyAppearanceCopy(copy:AppearanceCopy){
 const local=readAppearance()
 // The actual local media is never replaced or transmitted. A null background
 // also means the source device was using its own private media.
 return saveAppearance({palette:copy.palette,frame:copy.frame,effects:copy.effects,surprises:copy.surprises,background:local.background==='custom'||copy.background===null?local.background:copy.background},copy.mode)
}
