// Local synthetic accounts and solid-color media only; no real account or image.
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
let checks=0;const eq=(x,y)=>{assert.deepEqual(x,y);checks++},sleep=ms=>new Promise(r=>setTimeout(r,ms))
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,actor=Object.keys(tokens).find(id=>(req.headers.authorization||'').includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No fixture'})
 if(p.endsWith('/profiles'))return actor?send(200,{id:actor,username:'qa_'+(actor===a?'alfa':'beta'),display_name:'QA',role:'USER',status:'ACTIVE'}):send(200,null)
 return send(200,[])
})
async function main(){
 let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await sleep(250)}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  let external=0,uploads=0
  async function open(width=390,id=a){
   const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'})
   if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}])
   await ctx.addInitScript(({a,b})=>{if(sessionStorage.getItem('fixture-init'))return;for(const id of [a,b])localStorage.setItem('archiveNovaAppearance:v1:account:'+id,JSON.stringify({palette:'classic',background:'custom',effects:'off',frame:'archive'}));sessionStorage.setItem('fixture-init','1')},{a,b})
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());if([origin,db].includes(u.origin)||u.protocol==='blob:'){if(r.request().method()==='POST'&&u.origin===origin&&u.pathname.includes('upload'))uploads++;return r.continue()}external++;return r.abort()})
   const p=await ctx.newPage();await p.goto(origin+'/settings/appearance');return {ctx,p}
  }
  async function change(t,id){
   await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}])
   await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)
  }
  const panel=t=>t.p.locator('.nova-wallpaper-settings'),preview=t=>panel(t).locator('.nova-wallpaper-preview img'),wall=t=>t.p.locator('.nova-local-wallpaper')
  async function upload(t,color){
   const base64=await t.p.evaluate(color=>{const c=document.createElement('canvas');c.width=64;c.height=64;const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,0,64,64);return c.toDataURL('image/png').split(',')[1]},color)
   await panel(t).getByLabel('Escolher imagem ou vídeo').setInputFiles({name:'fixture-'+color.replace('#','')+'.png',mimeType:'image/png',buffer:Buffer.from(base64,'base64')})
  }
  async function ready(t){await panel(t).getByLabel('Escolher imagem ou vídeo').waitFor()}
  async function color(t){return preview(t).evaluate(async img=>{await img.decode();const c=document.createElement('canvas');c.width=1;c.height=1;const x=c.getContext('2d');x.drawImage(img,0,0,1,1);return Array.from(x.getImageData(0,0,1,1).data).slice(0,3)})}
  async function waitColor(t,channel,minimum=200){await t.p.waitForFunction(async({channel,minimum})=>{const img=document.querySelector('.nova-wallpaper-preview img');if(!img||!img.complete)return false;try{await img.decode();const c=document.createElement('canvas');c.width=1;c.height=1;const x=c.getContext('2d');x.drawImage(img,0,0,1,1);return x.getImageData(0,0,1,1).data[channel]>minimum}catch{return false}},{channel,minimum})}
  const saved=t=>panel(t).getByRole('status').filter({hasText:'Nenhum arquivo foi enviado'})
  if(process.env.NOVA_QA_LEGACY==='1'){
   const t=await open();await ready(t);await upload(t,'#f01010');await saved(t).waitFor();await preview(t).waitFor();await change(t,b);await sleep(800);eq(await preview(t).count(),1);eq(await wall(t).count(),1);await t.ctx.close();return
  }
  for(const width of [320,390,1366]){
   const t=await open(width,a);await ready(t);await upload(t,'#f01010');await saved(t).waitFor();await preview(t).waitFor();eq((await color(t))[0]>200,true)
   await change(t,b);await ready(t);await preview(t).waitFor({state:'detached'});await wall(t).waitFor({state:'detached'});eq(await preview(t).count(),0)
   await upload(t,'#1040f0');await saved(t).waitFor();await preview(t).waitFor();eq((await color(t))[2]>200,true)
   await change(t,a);await waitColor(t,0);eq((await color(t))[0]>200,true)
   await change(t,null);await ready(t);await preview(t).waitFor({state:'detached'});await wall(t).waitFor({state:'detached'});eq(await wall(t).count(),0)
   await change(t,b);await waitColor(t,2);eq((await color(t))[2]>200,true)
   await panel(t).getByRole('button',{name:'Excluir mídia local'}).click();await preview(t).waitFor({state:'detached'});await change(t,a);await waitColor(t,0);eq((await color(t))[0]>200,true);await t.ctx.close()
  }
  const d=await open();await ready(d)
  await d.p.evaluate(()=>{const original=Blob.prototype.arrayBuffer;Blob.prototype.arrayBuffer=async function(){if(this instanceof File&&this.name.startsWith('fixture-')){await new Promise(r=>setTimeout(r,1100))}return original.call(this)}})
  await upload(d,'#f01010');await change(d,b);await ready(d);await sleep(1500);eq(await preview(d).count(),0);eq(await wall(d).count(),0);await d.ctx.close()
  const l=await open();await ready(l)
  // Unowned v1 media is preserved but not automatically displayed or transferred.
  await l.p.evaluate(async()=>{const c=document.createElement('canvas');c.width=32;c.height=32;const x=c.getContext('2d');x.fillStyle='#00aa00';x.fillRect(0,0,32,32);const poster=await new Promise(r=>c.toBlob(r,'image/jpeg'));const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('archive-nova-wallpaper-v1',1);q.onupgradeneeded=()=>q.result.createObjectStore('private-media');q.onsuccess=()=>resolve(q.result);q.onerror=reject});await new Promise((resolve,reject)=>{const tx=db.transaction('private-media','readwrite');tx.objectStore('private-media').put({kind:'image',poster,opacity:.25,fit:'cover'},'current');tx.oncomplete=resolve;tx.onerror=reject});db.close();window.dispatchEvent(new StorageEvent('storage',{key:'archiveNovaWallpaperSignal:v1'}))})
  const restore=panel(l).getByRole('button',{name:'Recuperar fundo antigo'});await restore.waitFor();eq(await preview(l).count(),0);await restore.click();await panel(l).getByRole('button',{name:'Cancelar'}).click();eq(await preview(l).count(),0);await restore.waitFor();await restore.click();await panel(l).getByRole('button',{name:'Vincular a esta conta'}).click();await preview(l).waitFor();eq((await color(l))[1]>120,true);await change(l,b);await ready(l);await preview(l).waitFor({state:'detached'});eq(await restore.count(),0);await l.ctx.close()
  eq(external,0);eq(uploads,0)
 }finally{await browser?.close();app?.kill();stub.close();console.log('Wallpaper account lifecycle assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
