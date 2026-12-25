// Synthetic fixtures, CSS text-size/spacing stress, not a physical-device or native zoom test.
const fs=require('node:fs'),path=require('node:path'),axe=require('axe-core')
async function runAccountReflow(name,open,ready,selector){
 const baseline=process.env.NOVA_QA_BASELINE==='1',out=process.env.NOVA_QA_RESULTS||'/tmp/nova-account-reflow',rows=[]
 let checks=0,failures=0
 fs.mkdirSync(out,{recursive:true})
 const check=(ok,label)=>{checks++;if(!ok){failures++;console.log('Failure:',label)}}
 for(const [width,height] of [[320,640],[390,844],[768,1024],[1366,768]])for(const theme of ['light','dark'])for(const mode of ['double','spacing']){
  const t=await open(width,theme),p=t.p,tag=name+'-'+width+'-'+theme+'-'+mode
  try{
   await p.setViewportSize({width,height});await ready(t);const main=p.locator(selector);await main.waitFor();await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(450)
   // Use the provided readable list fallback rather than measuring decorative 3D book faces.
   if(name==='profile'){const toggle=main.getByRole('button',{name:'Ocultar estante',exact:true});if(await toggle.isVisible())await toggle.click()}
   const apply=await main.evaluate((root,{selector,mode})=>{
    const h=root.querySelector('h1'),size=parseFloat(getComputedStyle(h).fontSize),rules=[]
    if(mode==='spacing')return {size,css:selector+', '+selector+' *{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important;} '+selector+' p{margin-bottom:2em!important;}'}
    const nodes=[root,...root.querySelectorAll('*')].filter(e=>e instanceof HTMLElement&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden')
    for(const el of nodes){
     const parts=[];for(let n=el;n!==root;n=n.parentElement)parts.unshift(n.tagName.toLowerCase()+':nth-child('+([...n.parentElement.children].indexOf(n)+1)+')')
     const s=selector+(parts.length?' > '+parts.join(' > '):''),c=getComputedStyle(el)
     if(mode==='double'){const size=parseFloat(c.fontSize),line=c.lineHeight==='normal'?null:parseFloat(c.lineHeight);rules.push(s+'{font-size:'+size*2+'px!important;'+(line===null?'':'line-height:'+line*2+'px!important;')+'}')}
    }
    return {size,css:rules.join('\n')}
   },{selector,mode})
   await p.addStyleTag({content:apply.css});await p.waitForFunction(({selector,size,mode})=>{const c=getComputedStyle(document.querySelector(selector+' h1'));return mode==='double'?parseFloat(c.fontSize)>=size*1.8:parseFloat(c.letterSpacing)>=parseFloat(c.fontSize)*.115},{selector,size:apply.size,mode});await p.waitForTimeout(250)
   const metrics=await main.evaluate(root=>{
    const clipped=[],offPage=[],heading=root.querySelector('h1'),hstyle=getComputedStyle(heading)
    const scrollRegion=e=>e.closest('.admin-table-wrap,.contribution-scroll,.nova-shelf-scroll')
    for(const e of root.querySelectorAll('*')){
     if(!(e instanceof HTMLElement)||!e.getClientRects().length||getComputedStyle(e).visibility==='hidden'||scrollRegion(e))continue
     if(e.closest('[aria-hidden="true"],.contribution-date-caption,.nova-shelf-screen-reader'))continue
     for(const n of e.childNodes){
      if(n.nodeType!==Node.TEXT_NODE||!n.textContent.trim())continue
      const range=document.createRange();range.selectNodeContents(n)
      for(const r of range.getClientRects()){
       if(!r.width)continue
       if(r.left < -2 || r.right > innerWidth+2)offPage.push({tag:e.tagName,cls:e.className,text:n.textContent.trim().slice(0,65),left:Math.round(r.left),right:Math.round(r.right)})
       for(let a=e;a&&a!==root;a=a.parentElement){
        const c=getComputedStyle(a),b=a.getBoundingClientRect()
        if((['hidden','clip'].includes(c.overflowX)&&(r.left<b.left-2||r.right>b.right+2))||(['hidden','clip'].includes(c.overflowY)&&(r.top<b.top-2||r.bottom>b.bottom+2))) {clipped.push({tag:e.tagName,cls:e.className,ancestor:a.className,text:n.textContent.trim().slice(0,65)});break}
       }
      }
     }
    }
    return {headingSize:parseFloat(hstyle.fontSize),headingSpacing:hstyle.letterSpacing,doc:document.documentElement.scrollWidth,width:innerWidth,offPage,clipped}
   })
   check(mode==='double'?metrics.headingSize>=apply.size*1.8:parseFloat(metrics.headingSpacing)>=metrics.headingSize*.115,tag+' override applied')
   check(metrics.doc<=width+1,tag+' document overflow '+metrics.doc)
   check(metrics.offPage.length===0,tag+' off-page text '+JSON.stringify(metrics.offPage.slice(0,8)))
   check(metrics.clipped.length===0,tag+' clipped text '+JSON.stringify(metrics.clipped.slice(0,8)))
   if(name==='admin'){const input=main.getByRole('textbox',{name:'Buscar usuário'});const w=await input.evaluate(e=>e.getBoundingClientRect().width);check(w>=120,tag+' searchable field width '+w)}
   if(name==='profile'&&!baseline){
    const posts=main.locator('.profile-posts'),cards=posts.locator('article')
    check(await cards.count()===2,tag+' two original posts')
    check(await cards.first().getByText('0 curtidas',{exact:true}).isVisible(),tag+' labelled likes')
    check(await cards.first().getByText('0 comentários',{exact:true}).isVisible(),tag+' labelled comments')
    check(await cards.first().locator('time').getAttribute('datetime')===new Date(0).toISOString(),tag+' readable date semantics')
    check(await posts.getByRole('link',{name:'Ver todos os posts →'}).evaluate(el=>{const c=getComputedStyle(el),r=el.getBoundingClientRect();return c.textDecorationLine.includes('underline')&&r.height>=44}),tag+' post link visible and target size')
    check(await cards.first().evaluate(el=>getComputedStyle(el).borderTopWidth!=='0px'),tag+' card distinction')
   }
   const controls=main.locator('button:not([disabled]), a[href], select:not([disabled]), input:not([disabled]), summary'),focusFailures=[]
   await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:path.join(out,tag+'-top.png')})
   if(name==='profile'){await main.locator('.profile-posts').evaluate(e=>e.scrollIntoView({block:'center'}));await p.screenshot({path:path.join(out,tag+'-posts.png')})}
   for(let i=0;i<await controls.count();i++){
    const el=controls.nth(i);if(!await el.isVisible())continue
    // Normal focus and scroll navigation, never submit or change data.
    await el.focus()
    await el.evaluate(e=>e.scrollIntoView({block:'center',inline:'center'}))
    await p.waitForTimeout(30)
    const state=await el.evaluate(e=>{const rects=[...e.getClientRects()],points=rects.map(r=>({x:r.left+r.width/2,y:r.top+r.height/2})),visible=points.filter(({x,y})=>x>=0&&x<=innerWidth&&y>=0&&y<=innerHeight);return{label:e.getAttribute('aria-label')||e.textContent.trim().slice(0,65)||e.placeholder||e.tagName,focused:document.activeElement===e,inViewport:visible.length>0,hit:visible.some(({x,y})=>{const hit=document.elementFromPoint(x,y);return !!hit&&e.contains(hit)}),rects:rects.map(r=>[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)])}})
    check(state.focused&&state.inViewport&&state.hit,tag+' control '+JSON.stringify(state))
    if(!(state.focused&&state.inViewport&&state.hit))focusFailures.push(state)
   }
   let audit=null
   if(!baseline){await p.evaluate(axe.source);audit=await main.evaluate(async e=>{const a=await window.axe.run(e,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return{violations:a.violations.map(v=>v.id),incomplete:a.incomplete.reduce((n,v)=>n+v.nodes.length,0)}});check(audit.violations.length===0,tag+' axe '+audit.violations.join(','))}
   await p.screenshot({path:path.join(out,tag+'-focused.png')})
   rows.push({name,width,height,theme,mode,metrics,focusFailures,audit})
  }finally{await t.ctx.close()}
 }
 fs.writeFileSync(path.join(out,'results-'+name+'.json'),JSON.stringify({name,checks,failures,rows},null,2))
 console.log(name,{checks,failures,rows:rows.length});if(!baseline&&failures)throw Error('Reflow checks failed: '+failures)
}
module.exports={runAccountReflow}
