/** No network requests, user data, durable account identifier or analytics. */
export const NOVA_SURPRISES_ENABLED=process.env.NEXT_PUBLIC_NOVA_SURPRISES==='true'
export const SURPRISE_COOLDOWN_MS=20*60*1000
export const SURPRISE_DELAY_MS=12_000
export const SURPRISE_DURATION_MS=3200
export const SURPRISE_KEY='archiveNovaSurprise:last:v1'
export const SURPRISES=['comet','cat','book'] as const
export type Surprise=typeof SURPRISES[number]

export function chooseSurprise(random:number):Surprise|null{
 if(!Number.isFinite(random)||random<0||random>=.18)return null
 return SURPRISES[Math.min(SURPRISES.length-1,Math.floor(random/.06))]
}
export function cooldownReady(last:string|null,now:number){
 if(!Number.isFinite(now)||now<0)return false
 if(last===null)return true
 const time=Number(last)
 return Number.isFinite(time)&&time>=0&&now-time>=SURPRISE_COOLDOWN_MS
}
