import assert from 'node:assert/strict'
import { makePublicOfflineCopy, readOfflineCopy, saveOfflineCopy, removeOfflineCopy, purgeLegacyOfflineWorks, canUseOfflineFallback } from '../../lib/offline-work.ts'
class MemoryStorage {
  data=new Map(); get length(){return this.data.size}
  getItem(k){return this.data.get(k)??null} setItem(k,v){this.data.set(k,v)} removeItem(k){this.data.delete(k)}
  key(i){return [...this.data.keys()][i]??null} clear(){this.data.clear()}
}
let checks=0
function eq(a,b){assert.equal(a,b);checks++}
const id='00000000-0000-4000-8000-000000000001'
const published={id:'00000000-0000-4000-8000-000000000002',work_id:id,status:'PUBLISHED',content:'<p>PUBLIC-QA</p>',word_count:1}
const draft={id:'00000000-0000-4000-8000-000000000003',work_id:id,status:'DRAFT',content:'<p>PRIVATE-DRAFT-QA</p>',word_count:3}
const scheduled={...draft,id:'00000000-0000-4000-8000-000000000004',status:'SCHEDULED'}
const work={id,visibility:'PUBLIC',status:'ONGOING',rating:'GENERAL',published_at:'2026-01-01',title:'Public test',fandoms:[],tags:[],kudosed:true,bookmarked:true,subscribed:true,series:[{id:'private-series',title:'PRIVATE-SERIES-QA'}]}
const raw={work,chapters:[published,draft,scheduled]}
const copy=makePublicOfflineCopy(id,raw,raw)
eq(copy.chapters.length,1);eq(copy.chapters[0].content,published.content);eq(copy.work.series.length,0)
eq(copy.work.kudosed,false);eq(copy.work.bookmarked,false);eq(copy.work.subscribed,false)
eq(copy.work.chapter_count,1);eq(copy.work.word_count,1)
for (const visibility of ['PRIVATE','REGISTERED','UNLISTED',undefined])eq(makePublicOfflineCopy(id,{...raw,work:{...work,visibility}},raw),null)
for (const rating of ['MATURE','EXPLICIT','NOT_RATED',undefined])eq(makePublicOfflineCopy(id,{...raw,work:{...work,rating}},raw),null)
eq(makePublicOfflineCopy(id,{...raw,work:{...work,status:'DRAFT'}},raw),null)
eq(makePublicOfflineCopy(id,{...raw,work:{...work,published_at:null}},raw),null)
eq(makePublicOfflineCopy(id,{...raw,chapters:[draft,scheduled]},raw),null)
eq(makePublicOfflineCopy(id,{...raw,chapters:[{...published,status:undefined}]},raw),null)
eq(makePublicOfflineCopy(id,{...raw,chapters:[{...published,work_id:'other'}]},raw),null)
const store=new MemoryStorage(),now=Date.now()
store.setItem('archive-nova:offline-work:'+id+':v1',JSON.stringify(raw))
store.setItem('archive-nova:writer:draft:v1','keep')
purgeLegacyOfflineWorks(store);eq(store.getItem('archive-nova:offline-work:'+id+':v1'),null)
eq(store.getItem('archive-nova:writer:draft:v1'),'keep')
eq(saveOfflineCopy(store,id,raw,now),false)
eq(saveOfflineCopy(store,id,copy,now),true)
eq(JSON.stringify(readOfflineCopy(store,id,now)).includes('PRIVATE-DRAFT-QA'),false)
eq(JSON.stringify(readOfflineCopy(store,id,now)).includes('PRIVATE-SERIES-QA'),false)
eq(readOfflineCopy(store,id,now+24*60*60*1000),null)
eq(store.getItem('archive-nova:offline-work:'+id+':v2'),null)
eq(saveOfflineCopy(store,id,copy,now),true)
removeOfflineCopy(store,id);eq(readOfflineCopy(store,id,now),null)
eq(canUseOfflineFallback(0,false),true)
for(const code of [200,400,401,403,404,429,500,503,undefined])eq(canUseOfflineFallback(code,false),false)
eq(canUseOfflineFallback(0,true),false)
eq(readOfflineCopy(null,id,now),null);eq(saveOfflineCopy(null,id,copy,now),false)
eq(saveOfflineCopy(store,id,copy,now-25*60*60*1000),true)
purgeLegacyOfflineWorks(store);eq(readOfflineCopy(store,id,now),null)
console.log('Offline privacy checks:',checks)
