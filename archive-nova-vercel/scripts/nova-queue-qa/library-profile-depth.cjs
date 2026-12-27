/** Local fixture visual validation. All data and authorization are supplied by the original synthetic fixture. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),axe=require('axe-core')
const variants=[...['light','dark'].flatMap(theme=>[320,390,1366].map(width=>({theme,width,frame:'archive',palette:'classic',effects:'full'}))),...['medieval','victorian','cozy','lofi','beach'].map(frame=>({theme:'dark',width:390,frame,palette:'classic',effects:'full'})),{theme:'light',width:390,frame:'archive',palette:'contrast',effects:'full'},{theme:'dark',width:390,frame:'victorian',palette:'classic',effects:'off'}]
async function runDepth(kind,open,ready){
 let checks=0,axeViews=0
 const out=process.env.NOVA_QA_SCREENSHOTS
 fs.mkdirSync(out,{recursive:true})
 const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++}
 const shadow=l=>l.evaluate(e=>getComputedStyle(e).boxShadow)
 const radius=l=>l.evaluate(e=>getComputedStyle(e).borderTopLeftRadius)
 for(const v of variants){
  const {width,theme,frame,palette,effects}=v,t=await open(v),p=t.p,flat=palette==='contrast'||effects==='off',name=kind+'-'+width+'-'+theme+'-'+frame+'-'+palette+'-'+effects
  try{
   await ready(t)
   const root=p.locator('html')
   eq(await root.getAttribute('data-nova-frame'),frame,name+' frame')
   eq(await root.getAttribute('data-nova-effects'),effects,name+' effects')
   eq(await root.getAttribute('data-nova-palette'),palette,name+' palette')
   const scope=p.locator(kind==='library'?'.nova-library-polished':'.nova-profile-polished')
   const disclosure=scope.locator(kind==='library'?'.library-catalog-drawer>summary':'.profile-catalog>summary')
   const card=scope.locator(kind==='library'?'.library-work-card':'.profile-work-card').first()
   const control=kind==='library'?scope.locator('.library-tabs button').nth(1):scope.locator('.profile-more-button')
   await control.waitFor();eq((await shadow(control))==='none',flat,name+' control elevation')
   const active=kind==='library'?scope.locator('.library-tabs button[aria-pressed=true]'):scope.locator('.profile-actions .following')
   await active.waitFor()
   if(kind==='library'&&!flat)eq((await shadow(active))!==(await shadow(control)),true,name+' active and inactive differ')
   if(frame!=='archive'&&!flat)eq(await radius(control),await control.evaluate(e=>getComputedStyle(document.documentElement).getPropertyValue('--frame-radius').trim().split(' ')[0]),name+' frame radius')
   await p.screenshot({path:path.join(out,name+'-top.png')})
   if(kind==='library'){
    const history=scope.locator('.library-tabs button').last()
    await history.focus();await history.press('Enter');eq(await history.getAttribute('aria-pressed'),'true',name+' keyboard filter')
    const all=scope.locator('.library-tabs button').first();await all.click();eq(await all.getAttribute('aria-pressed'),'true',name+' return all')
   }else{
    await control.focus();eq(await control.evaluate(e=>document.activeElement===e),true,name+' block action keyboard focus (no click)')
   }
   await disclosure.focus();await disclosure.press('Enter')
   await card.waitFor();eq((await shadow(card))==='none',flat,name+' card depth')
   eq(await disclosure.evaluate(e=>e.parentElement.open),true,name+' open disclosure')
   if(kind==='library'){
    const select=card.locator('select');eq((await shadow(select))==='none',flat,name+' select depth')
    eq(await select.evaluate(e=>e.getBoundingClientRect().height>=44),true,name+' select touch size')
   }
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,name+' reflow')
   await disclosure.scrollIntoViewIfNeeded();await p.screenshot({path:path.join(out,name+'-catalog.png')})
   if(width===390&&frame==='archive'&&palette==='classic'){
     await p.evaluate(axe.source)
     const r=await p.evaluate(sel=>window.axe.run(document.querySelector(sel),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}).then(a=>({violations:a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:a.incomplete.length})),kind==='library'?'.library-catalog-drawer':'.profile-catalog')
     console.log('DEPTH AXE',name,JSON.stringify(r));axeViews++
     eq(r.violations.length,0,name+' catalog automated accessibility')
   }
   await disclosure.press('Enter');eq(await disclosure.evaluate(e=>e.parentElement.open),false,name+' close disclosure')
   console.log('DEPTH OK',name)
  }finally{await t.ctx.close()}
 }
 console.log('PASS',checks,kind+' depth checks',axeViews+' axe views')
}
module.exports={runDepth}
