const {chromium}=require('playwright'),{spawn}=require('node:child_process'),assert=require('node:assert/strict'),{mkdirSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..'),axe=require('axe-core')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119'
const fixtures=['O Arquivo das Estrelas','A casa das conchas','Cartas de inverno'].map((title,i)=>({id:'00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),creator_id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',title,summary:'Uma história fictícia de teste, com aventuras e cartas antigas.',rating:'GENERAL',visibility:'PUBLIC',status:'ONGOING',language:'pt-BR',fandoms:['Original'],tags:['Fantasia','Aventura'],total_count:3,author_username:'autorqa',author_display_name:'Autor QA',word_count:8000,chapter_count:4,kudos_count:12,hits_count:104}))
const themes=[['medieval','paper'],['victorian','noir'],['cozy','sakura'],['lofi','astral'],['beach','ocean']]
let checks=0,scans=0;function eq(a,b){assert.equal(a,b);checks++}
;(async()=>{
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  for(const width of [320,390,1366]){
   const ctx=await browser.newContext({viewport:{width,height:width<500?900:1000},deviceScaleFactor:width<500?2:1,serviceWorkers:'block',reducedMotion:'reduce'})
   let outside=0
   await ctx.route('**/*',r=>{
    const u=new URL(r.request().url())
    if(u.origin===origin)return r.continue()
    if(u.origin===db)return r.fulfill({status:u.pathname==='/auth/v1/user'?401:200,contentType:'application/json',headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'},body:JSON.stringify(u.pathname.endsWith('/search_works')?fixtures:u.pathname.endsWith('/search_suggestions')?{works:[{id:fixtures[0].id,title:'Sugestão QA',author_username:'autorqa'}]}:u.pathname.endsWith('/platform_stats')?{works:3,users:1,fandoms:1,words:24000}:[])})
    outside++;return r.abort()
   })
   const p=await ctx.newPage();let errors=[];p.on('pageerror',e=>errors.push(e.message))
   await p.goto(origin+'/explore?q=qa');const card=p.locator('.work-card').first();await card.waitFor()
   const suggestions=p.locator('.search-suggestions-v47'),search=p.getByRole('searchbox',{name:'Buscar obras, autores, fandoms ou tags'})
   eq(await suggestions.count(),0)
   await search.focus();await suggestions.waitFor();eq(await suggestions.getByRole('link',{name:/Sugestão QA/}).count(),1)
   await search.press('Escape');eq(await suggestions.count(),0)
   await search.click();await suggestions.waitFor();await suggestions.getByRole('link',{name:/Sugestão QA/}).focus();eq(await suggestions.count(),1)
   await card.getByRole('button',{name:'Abrir '+fixtures[0].title}).focus();eq(await suggestions.count(),0)
   for(const [frame,palette] of themes){
    for(const mode of ['light','dark']){
     await p.evaluate(({frame,palette,mode})=>{localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette,frame,effects:'off',background:'default'}));localStorage.setItem('archiveNovaTheme',mode);window.dispatchEvent(new Event('archive-nova:appearance-change'))},{frame,palette,mode})
     await p.waitForFunction(({frame,mode})=>document.documentElement.dataset.novaFrame===frame&&document.documentElement.dataset.theme===mode,{frame,mode})
     const s=await card.evaluate(el=>{const c=getComputedStyle(el);return {source:c.borderImageSource,width:c.borderImageWidth,overflow:document.documentElement.scrollWidth>innerWidth+1}})
     eq(s.source.includes('/nova-frames/'+frame+'.svg'),true);eq(s.overflow,false);eq(await p.locator('.explore-v47').evaluate(el=>parseFloat(getComputedStyle(el).paddingLeft)>=12),true);eq(await p.locator('.explore-v47-hero').evaluate(el=>getComputedStyle(el).borderImageSource.includes('/nova-frames/')),true)
     eq(await p.locator('.work-card').count(),3);if(width<500){const b=p.locator('.explore-v47-filter-toggle');eq(await b.evaluate(el=>getComputedStyle(el).borderRadius),'10px');eq(await b.evaluate(el=>el.getBoundingClientRect().height>=44),true)}
     const title=card.getByRole('heading',{name:fixtures[0].title});eq(await title.isVisible(),true)
     const action=card.getByRole('button',{name:'Adicionar bookmark'});eq(await action.isEnabled(),true)
     // Focus remains visible on the title's button and user can open it.
     await card.getByRole('button',{name:'Abrir '+fixtures[0].title}).focus();eq(await p.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Abrir '+fixtures[0].title);eq(await card.locator('.work-title-wrap').evaluate(el=>getComputedStyle(el).outlineStyle),'solid')
     if(width===390){await p.addScriptTag({content:axe.source});const a=await p.evaluate(async()=>await axe.run('.explore-v47-results',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));assert.equal(a.violations.length,0,JSON.stringify(a.violations.map(x=>({id:x.id,nodes:x.nodes.map(n=>n.target)}))));scans++}
     if(process.env.NOVA_QA_SCREENSHOTS&&((width===1366&&mode==='dark')||(width===390&&mode==='light'))){
      mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await p.locator('h1').click();await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/surface-'+frame+'-'+mode+'-'+width+'.png'})
      await card.scrollIntoViewIfNeeded();await card.screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/card-'+frame+'-'+mode+'-'+width+'.png'})
     }
    }
   }
   await p.evaluate(()=>{localStorage.setItem('archiveNovaAppearance:v1',JSON.stringify({palette:'contrast',frame:'medieval',effects:'off',background:'default'}));window.dispatchEvent(new Event('archive-nova:appearance-change'))});await p.waitForFunction(()=>document.documentElement.dataset.novaPalette==='contrast');eq(await card.evaluate(el=>getComputedStyle(el).borderImageSource),'none')
   eq(outside,0);eq(errors.length,0);await ctx.close()
  }
  console.log('Nova ornamental surface assertions:',checks,'axe scans:',scans)
 }finally{await browser?.close();app.kill()}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
