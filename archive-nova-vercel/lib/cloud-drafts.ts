import type { WriterChapterStage } from '@/lib/writer-experience'

export type CloudDraftChapter = {
  id: string
  title: string
  content_html: string
  content_json: Record<string, unknown>
  word_count: number
  position: number
  revision: number
  updated_at: string
  stage?: WriterChapterStage
  synopsis?: string
  pov?: string
  target_words?: number | null
  scheduled_for?: string | null
}

export type CloudDraft = {
  id: string
  title: string
  revision: number
  created_at: string
  updated_at: string
  daily_word_goal?: number
  weekly_word_goal?: number
  project_word_goal?: number | null
  publish_scheduled_for?: string | null
  chapters: CloudDraftChapter[]
}

export type CloudDraftListItem = {
  id: string
  title: string
  revision: number
  created_at: string
  updated_at: string
  chapter_count: number
  word_count: number
  first_chapter_title: string
  daily_word_goal?: number
  weekly_word_goal?: number
  project_word_goal?: number | null
  today_words?: number
  week_words?: number
}

export type DraftMirror = {
  version: 2
  ownerId: string
  draftId: string
  chapterId: string
  title: string
  chapterTitle: string
  content: string
  updatedAt: string
  pendingSync: boolean
}

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function cloudMirrorKey(draftId:string,ownerId:string){return `archive-nova:writer:cloud:${ownerId}:${draftId}:v2`}
const legacyKey=(draftId:string)=>`archive-nova:writer:cloud:${draftId}:v1`

/** Legacy snapshots lack an authenticated owner. Never apply or delete them
 * automatically: collaborators may have written them on a shared device. */
export function hasLegacyPendingMirror(draftId:string){
  if(typeof window==='undefined'||!uuid.test(draftId))return false
  try{const old=JSON.parse(window.localStorage.getItem(legacyKey(draftId))||'null');return old?.version===1&&old?.draftId===draftId&&old?.pendingSync===true}catch{return false}
}

export function readCloudMirror(draftId:string,ownerId:string):DraftMirror|null{
  if(typeof window==='undefined'||!uuid.test(draftId)||!uuid.test(ownerId))return null
  try{
    const raw=window.localStorage.getItem(cloudMirrorKey(draftId,ownerId))
    if(!raw)return null
    const parsed=JSON.parse(raw) as Partial<DraftMirror>
    if(parsed.version!==2||parsed.ownerId!==ownerId||parsed.draftId!==draftId||!parsed.chapterId)return null
    return {version:2,ownerId,draftId,chapterId:String(parsed.chapterId),title:typeof parsed.title==='string'?parsed.title:'',chapterTitle:typeof parsed.chapterTitle==='string'?parsed.chapterTitle:'',content:typeof parsed.content==='string'?parsed.content:'<p></p>',updatedAt:typeof parsed.updatedAt==='string'?parsed.updatedAt:new Date(0).toISOString(),pendingSync:parsed.pendingSync===true}
  }catch{return null}
}
export function writeCloudMirror(value:DraftMirror){
  if(typeof window==='undefined'||value.version!==2||!uuid.test(value.ownerId)||!uuid.test(value.draftId))return
  try{window.localStorage.setItem(cloudMirrorKey(value.draftId,value.ownerId),JSON.stringify(value))}catch{/* storage may be unavailable */}
}
export function clearCloudMirror(draftId:string,ownerId:string){
  if(typeof window!=='undefined'&&uuid.test(draftId)&&uuid.test(ownerId)){try{window.localStorage.removeItem(cloudMirrorKey(draftId,ownerId))}catch{}}
}
