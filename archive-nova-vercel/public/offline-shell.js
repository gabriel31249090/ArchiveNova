'use strict'
// Standalone reader, independent of Next chunks, only explicit public v2 snapshots.
const prefix='archive-nova:offline-work:'
const ttl=86400000
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const $=id=>document.getElementById(id)
const key=id=>prefix+id+':v2'
function remove(id){try{localStorage.removeItem(key(id));localStorage.removeItem(prefix+id+':v1')}catch{}}
function read(id){
 if(!uuid.test(id))return null
 try{
  localStorage.removeItem(prefix+id+':v1')
  const raw=localStorage.getItem(key(id));if(!raw)return null
  const e=JSON.parse(raw),d=e.detail,w=d?.work,now=Date.now()
  if(e.version!==2||!Number.isFinite(e.savedAt)||e.savedAt>now||now-e.savedAt>=ttl||!w||w.id!==id||w.visibility!=='PUBLIC'
   ||!['ONGOING','COMPLETE','HIATUS'].includes(w.status)||!['GENERAL','TEEN'].includes(w.rating)||typeof w.published_at!=='string'||!w.published_at
   ||typeof w.title!=='string'||!Array.isArray(w.fandoms)||!Array.isArray(w.tags)||!Array.isArray(w.series)||w.series.length
   ||w.kudosed!==false||w.bookmarked!==false||w.subscribed!==false||!Array.isArray(d.chapters)||!d.chapters.length
   ||!d.chapters.every(c=>c&&c.work_id===id&&c.status==='PUBLISHED'&&typeof c.id==='string'&&typeof c.content==='string')){
   remove(id);return null
  }
  return d
 }catch{remove(id);return null}
}
const allowed=new Set(['P','BR','H1','H2','H3','H4','STRONG','B','EM','I','U','S','BLOCKQUOTE','UL','OL','LI','PRE','CODE','HR'])
const exclude=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','IMG','VIDEO','AUDIO','LINK','META','TEMPLATE','FORM','INPUT','BUTTON'])
function renderChapter(chapter){
 const target=$('content');target.replaceChildren()
 // The template is inert. Copy only text and explicitly permitted elements,
 // never attributes, links, scripts, images or arbitrary HTML into the document.
 const tpl=document.createElement('template');tpl.innerHTML=chapter.content
 function copy(node,parent,depth){
  if(depth>80)return
  if(node.nodeType===Node.TEXT_NODE){parent.append(document.createTextNode(node.textContent||''));return}
  if(node.nodeType!==Node.ELEMENT_NODE||exclude.has(node.tagName))return
  const next=allowed.has(node.tagName)?document.createElement(node.tagName.toLowerCase()):parent
  if(next!==parent)parent.append(next)
  for(const child of node.childNodes)copy(child,next,depth+1)
 }
 for(const child of tpl.content.childNodes)copy(child,target,0)
}
function show(id){
 const detail=read(id)
 $('reader').hidden=!detail
 if(!detail){$('status').textContent='Nenhuma cópia pública offline válida desta obra.';return}
 $('work-title').textContent=detail.work.title
 $('work-author').textContent=detail.work.author_display_name||detail.work.author_username||''
 $('chapter').replaceChildren()
 detail.chapters.forEach((c,i)=>{
  const option=document.createElement('option');option.value=String(i);option.textContent=c.title||'Capítulo '+c.chapter_number;$('chapter').append(option)
 })
 function render(){
  const latest=read(id)
  if(!latest){$('content').replaceChildren();$('reader').hidden=true;$('status').textContent='Esta cópia expirou.';return}
  const chapter=latest.chapters[Number($('chapter').value)]
  if(chapter)renderChapter(chapter)
 }
 $('chapter').onchange=render
 $('remove').onclick=()=>{remove(id);$('content').replaceChildren();$('reader').hidden=true;list()}
 render()
}
function list(){
 const ul=$('saved-list');ul.replaceChildren()
 let ids=[]
 try{
  for(let i=localStorage.length-1;i>=0;i--){
   const k=localStorage.key(i)
   if(k?.startsWith(prefix)&&k.endsWith(':v1'))localStorage.removeItem(k)
   else if(k?.startsWith(prefix)&&k.endsWith(':v2'))ids.push(k.slice(prefix.length,-3))
  }
 }catch{}
 for(const id of ids){
  const d=read(id);if(!d)continue
  const li=document.createElement('li'),link=document.createElement('a')
  link.href='/works/'+encodeURIComponent(id)
  link.textContent=d.work.title
  li.append(link);ul.append(li)
 }
 $('status').textContent=ul.children.length?'':'Nenhuma obra pública salva para ler offline.'
}
list()
const path=location.pathname.match(/^\/works\/([^/]+)\/?$/)
const id=path?.[1]
if(id)show(id)
// The public snapshot may expire while the tab is open.
setInterval(()=>{if(id&&!$('reader').hidden&&!read(id)){ $('content').replaceChildren();$('reader').hidden=true;list() }},60000)
