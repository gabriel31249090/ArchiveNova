/** No user data, durable account identifier or analytics. Mascot frames are local, loaded only on a rare event. */
export const NOVA_SURPRISES_ENABLED=process.env.NEXT_PUBLIC_NOVA_SURPRISES==='true'
export const SURPRISE_COOLDOWN_MS=20*60*1000
export const SURPRISE_DELAY_MS=12_000
export const SURPRISE_DURATION_MS=3200
export const SURPRISE_KEY='archiveNovaSurprise:last:v1'
export const SURPRISES=['comet','cat','book'] as const
export const MASCOT_SURPRISES=['mascot-wave','mascot-read','mascot-jump'] as const
export type Surprise=typeof SURPRISES[number]|typeof MASCOT_SURPRISES[number]
export type SurpriseLocation='landing'|'home'|'shelf'|'teaser'
export const MASCOT_SURPRISES_ENABLED=process.env.NEXT_PUBLIC_NOVA_MASCOT_PREVIEW==='true'&&NOVA_SURPRISES_ENABLED

export function chooseSurprise(random:number,location:SurpriseLocation='home',mascotEnabled=false):Surprise|null{
 if(!Number.isFinite(random)||random<0||random>=.18)return null
 if(location==='home'&&mascotEnabled)return null
 if(location==='shelf')return mascotEnabled?'mascot-read':null
 if(location==='teaser')return mascotEnabled?MASCOT_SURPRISES[Math.min(2,Math.floor(random/.06))]:null
 if(location==='landing'&&mascotEnabled){const all=[...SURPRISES,...MASCOT_SURPRISES];return all[Math.min(all.length-1,Math.floor(random/.03))]}
 return SURPRISES[Math.min(SURPRISES.length-1,Math.floor(random/.06))]
}
export function cooldownReady(last:string|null,now:number){
 if(!Number.isFinite(now)||now<0)return false
 if(last===null)return true
 const time=Number(last)
 return Number.isFinite(time)&&time>=0&&now-time>=SURPRISE_COOLDOWN_MS
}
