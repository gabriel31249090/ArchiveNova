/** Local fictional feed; no real reading history or user data. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)}
const session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)})
const cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
const card=(title,bookmarked)=>({id:'cccccccc-cccc-4ccc-accc-cccccccccccc',creator_id:'dddddddd-dddd-4ddd-addd-dddddddddddd',title,summary:'Sinopse QA',rating:'GENERAL',status:'ONGOING',visibility:'PUBLIC',language:'pt-BR',author_username:'qa_author',author_display_name:'QA Author',fandoms:[],tags:[],bookmarks_count:1,bookmarked,word_count:1000,chapter_count:1,created_at:new Date(0).toISOString(),updated_at:new Date(0).toISOString()})
let waitOld=false,waitWrite=false,reads=[],writes=0,checks=0
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);let body={};try{body=JSON.parse(Buffer.concat(chunks))}catch{}
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/discovery_feed')){reads.push({actor,mode:body.feed_mode});if(waitOld&&actor===a)await new Promise(r=>setTimeout(r,1200));const title=actor===a?'Feed Alfa QA':actor===b?'Feed Beta QA':'Feed visitante QA';return send(200,[{work:card(title+(body.feed_mode==='RECENT'?' recente':''),actor===a||actor===b&&waitWrite),reason:actor===a?'Preferência privada Alfa QA':'Descoberta pública QA',reason_code:actor===a?'TAG':'DISCOVERY'}])}
 if(p.endsWith('/toggle_bookmark')){writes++;if(waitWrite)await new Promise(r=>setTimeout(r,1200));return send(200,false)}
 if(p.endsWith('/profiles'))return actor?send(200,{id:actor,username:'qa_viewer',display_name:'QA Viewer',role:'USER',status:'ACTIVE'}):send(200,null)
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
async function main(){
 let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(width=390,id=a,theme=null){const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce',colorScheme:theme||'light'});if(id)await ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());if(theme)await ctx.addInitScript(theme=>localStorage.setItem('archiveNovaTheme',theme),theme);const p=await ctx.newPage();await p.goto(origin+'/feed');return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const seen=(t,title)=>t.p.getByText(title,{exact:true}).first().waitFor()
  const count=(t,title)=>title.startsWith('Preferência')?t.p.locator('.recommendation-reason').filter({hasText:title}).count():t.p.getByText(title,{exact:true}).count()
  if(process.env.NOVA_QA_AUTH_VISUAL==='1'){
    const fs=require('node:fs'),path=require('node:path'),axe=require('axe-core'),out=process.env.NOVA_QA_SCREENSHOTS
    if(!out)throw Error('Set local screenshot directory')
    fs.mkdirSync(out,{recursive:true});const results=[]
    for(const theme of ['light','dark'])for(const width of [320,390,1366]){
      const t=await open(width,a,theme);await seen(t,'Feed Alfa QA');const page=t.p
      await page.evaluate(axe.source)
      const result=await page.evaluate(async()=>({layout:{width:innerWidth,scroll:document.documentElement.scrollWidth,theme:document.documentElement.dataset.theme,text:document.body.innerText.trim().length},audit:await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})}))
      const file=theme+'-'+width+'-feed-session-privacy.png';await page.screenshot({path:path.join(out,file),animations:'disabled'})
      results.push({theme,width,file,layout:result.layout,violations:result.audit.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:result.audit.incomplete.reduce((n,v)=>n+v.nodes.length,0)})
      await t.ctx.close()
    }
    eq(writes,0);fs.writeFileSync(path.join(out,'results-feed-session-privacy.json'),JSON.stringify({scope:'local fictional signed-in account, no mutations',results},null,2));console.log(JSON.stringify({views:results.length,violationViews:results.filter(r=>r.violations.length).length,overflow:results.filter(r=>r.layout.scroll>r.width+1).length,rules:[...new Set(results.flatMap(r=>r.violations.map(v=>v.id)))]}));return
  }
  if(process.env.NOVA_QA_LEGACY==='1'){const t=await open();await seen(t,'Feed Alfa QA');eq(await t.p.getByRole('button',{name:'Adicionar bookmark'}).count(),1);await change(t,b);await t.p.waitForTimeout(1500);eq(await count(t,'Preferência privada Alfa QA')>0,true);await t.ctx.close();return}
  for(const width of [320,390,1366]){const t=await open(width);await seen(t,'Feed Alfa QA');eq(await t.p.getByRole('button',{name:'Remover bookmark'}).count(),1);eq(await count(t,'Preferência privada Alfa QA')>0,true);await change(t,b);await seen(t,'Feed Beta QA');eq(await count(t,'Preferência privada Alfa QA'),0);eq(await t.p.getByRole('button',{name:'Adicionar bookmark'}).count(),1);await t.p.getByRole('button',{name:'Recém-publicadas'}).click();await seen(t,'Feed Beta QA recente');if(width<=390){const box=await t.p.locator('.discovery-item .work-card').boundingBox();eq(box.y<450,true)}if(width===390){await t.p.addScriptTag({content:require('axe-core').source});const scan=await t.p.evaluate(()=>axe.run('.discovery-page',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));eq(scan.violations.map(v=>v.id),[])}if(process.env.NOVA_QA_SCREENSHOTS){require('node:fs').mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await t.p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/feed-'+width+'.png'})}await change(t,null);await seen(t,'Feed visitante QA recente');eq(await count(t,'Feed Beta QA recente'),0);eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await t.ctx.close()}
  waitOld=true;let start=reads.length;const d=await open();for(let i=0;i<50&&!reads.slice(start).some(x=>x.actor===a);i++)await new Promise(r=>setTimeout(r,25));eq(reads.slice(start).some(x=>x.actor===a),true);await change(d,b);await seen(d,'Feed Beta QA');await d.p.waitForTimeout(1400);eq(await count(d,'Preferência privada Alfa QA'),0);eq(await count(d,'Feed Alfa QA'),0);await d.ctx.close();waitOld=false
  const t=await open();await seen(t,'Feed Alfa QA');waitWrite=true;let before=writes;await t.p.getByRole('button',{name:'Remover bookmark'}).click();for(let i=0;i<50&&writes===before;i++)await new Promise(r=>setTimeout(r,25));eq(writes,before+1);await change(t,b);await seen(t,'Feed Beta QA');await t.p.waitForTimeout(1400);eq(await t.p.getByRole('button',{name:'Remover bookmark'}).count(),1);eq(await count(t,'Preferência privada Alfa QA'),0);await t.ctx.close()
 }finally{await browser?.close();app?.kill();stub.close();console.log('Feed viewer lifecycle assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
