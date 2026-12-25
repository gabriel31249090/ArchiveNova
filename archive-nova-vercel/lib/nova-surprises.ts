/** No user data, durable account identifier or analytics. Mascot frames are local, loaded only on a rare event. */
export const NOVA_SURPRISES_ENABLED=process.env.NEXT_PUBLIC_NOVA_SURPRISES==='true'
export const SURPRISE_COOLDOWN_MS=20*60*1000
export const SURPRISE_DELAY_MS=12_000
export const SURPRISE_DURATION_MS=3200
export const MASCOT_BODY_DURATION_MS=1600
export const MASCOT_VISITOR_DURATION_MS=2050
export const SURPRISE_KEY='archiveNovaSurprise:last:v1'
export const SURPRISES=['comet','cat','book'] as const
export const MASCOT_SURPRISES=['mascot-wave','mascot-read','mascot-jump','mascot-bow','mascot-sleepy','mascot-recommend','mascot-lost','mascot-delight','mascot-idle-free','mascot-retrieve','mascot-read-context','mascot-run-circle'] as const
export type Surprise=typeof SURPRISES[number]|typeof MASCOT_SURPRISES[number]
export type SurpriseLocation='landing'|'home'|'shelf'|'author-shelf'|'teaser'|'home-teaser'|'lost'
export const MASCOT_SURPRISES_ENABLED=process.env.NEXT_PUBLIC_NOVA_MASCOT_PREVIEW==='true'&&NOVA_SURPRISES_ENABLED

export function chooseSurprise(random:number,location:SurpriseLocation='home',mascotEnabled=false):Surprise|null{
 if(!Number.isFinite(random)||random<0||random>=.18)return null
 if(location==='home'&&mascotEnabled)return null
 const contextual:Partial<Record<SurpriseLocation,readonly Surprise[]>>={
  shelf:['mascot-read-context','mascot-sleepy','mascot-retrieve'],
  'author-shelf':['mascot-recommend'],
  teaser:['mascot-wave','mascot-bow'],
  'home-teaser':['mascot-delight','mascot-idle-free','mascot-jump','mascot-run-circle'],
  lost:['mascot-lost'],
 }
 const choices=contextual[location]
 if(choices)return mascotEnabled?choices[Math.min(choices.length-1,Math.floor(random/.18*choices.length))]:null
 if(location==='landing'&&mascotEnabled){const all=[...SURPRISES,'mascot-wave','mascot-bow'] as const;return all[Math.min(all.length-1,Math.floor(random/.18*all.length))]}
 return SURPRISES[Math.min(SURPRISES.length-1,Math.floor(random/.06))]
}
export function cooldownReady(last:string|null,now:number){
 if(!Number.isFinite(now)||now<0)return false
 if(last===null)return true
 const time=Number(last)
 return Number.isFinite(time)&&time>=0&&now-time>=SURPRISE_COOLDOWN_MS
}
