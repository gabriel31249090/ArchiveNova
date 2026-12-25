// Local keyboard usability regression using the existing synthetic account fixtures.
const fs=require('node:fs'),path=require('node:path'),axe=require('axe-core')
async function runHorizontalScroll(name,open,ready,selector,dateLabel){
 const baseline=process.env.NOVA_QA_BASELINE==='1',out=process.env.NOVA_QA_RESULTS||'/tmp/nova-horizontal-scroll',results=[]
 let checks=0,failures=0
 const check=(ok,label)=>{checks++;if(!ok){failures++;console.log('Failure:',label);if(!baseline)throw Error(label)}}
 fs.mkdirSync(out,{recursive:true})
 try{
 for(const theme of ['light','dark'])for(const width of [320,390,768,1024,1366]){
  const t=await open(width,theme),p=t.p
  try{
   await p.setViewportSize({width,height:width===768?1024:width<768?844:768});await ready(t)
   const region=p.locator(selector).first();await region.waitFor()
   const metrics=()=>region.evaluate(e=>({focus:e===document.activeElement,scroll:e.scrollLeft,max:e.scrollWidth-e.clientWidth,doc:document.documentElement.scrollWidth<=innerWidth+1,role:e.getAttribute('role'),label:e.getAttribute('aria-label'),tab:e.getAttribute('tabindex')}))
   const initial=await metrics()
   let reached=false
   for(let i=0;i<150;i++){await p.keyboard.press('Tab');if((await metrics()).focus){reached=true;break}}
   const focused=await metrics()
   if(reached&&focused.max>1){for(let i=0;i<6;i++)await p.keyboard.press('ArrowRight');await p.waitForTimeout(400)}
   const scrolled=await metrics()
   await p.screenshot({path:path.join(out,`${name}-${width}-${theme}-region.png`)})
   check(initial.doc,`${name} ${width} ${theme} no document overflow`)
   check(!initial.max||reached,`${name} ${width} ${theme} keyboard reach`)
   check(initial.max<=1||scrolled.scroll>focused.scroll,`${name} ${width} ${theme} keyboard horizontal movement`)
   check(initial.role==='region'&&!!initial.label&&initial.tab==='0',`${name} ${width} ${theme} labelled focusable region`)
   if(!baseline&&initial.max>1){
    await p.keyboard.press('ArrowLeft');await p.waitForTimeout(100);check((await metrics()).scroll<scrolled.scroll,'left arrow '+name+' '+width)
    await p.keyboard.press('End');await p.waitForTimeout(100);check(Math.abs((await metrics()).scroll-initial.max)<=1,'end '+name+' '+width)
    await p.keyboard.press('Home');await p.waitForTimeout(100);check((await metrics()).scroll===0,'home '+name+' '+width)
    check((await metrics()).focus,'scroll focus retained '+name+' '+width)
   }
   let details=false,incomplete=0,violations=[],expandedAudit=null
   const auditRegion=async()=>{await p.evaluate(axe.source);return region.evaluate(async e=>{const a=await window.axe.run(e.closest('section')||e,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:a.violations.map(v=>v.id),incomplete:a.incomplete.reduce((n,v)=>n+v.nodes.length,0)}})}
   if(name==='profile'){
    const toggle=p.locator('.contribution-date-list > summary');details=await toggle.count()===1
    check(details,`${width} ${theme} accessible date/count alternative`)
    if(details){await toggle.focus();await p.keyboard.press('Enter');check(await toggle.evaluate(e=>e.parentElement.open),`keyboard open ${width} ${theme}`);check(await p.getByText(dateLabel,{exact:true}).isVisible(),'date visible');check(await p.getByText('9 contribuições',{exact:true}).isVisible(),'count visible');check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'expanded dates fit');check(await p.getByRole('table',{name:'Contribuições por data no último ano'}).isVisible(),'named data table');if(!baseline){expandedAudit=await auditRegion();check(!expandedAudit.violations.length,'expanded date table axe '+expandedAudit.violations.join(','))};await p.screenshot({path:path.join(out,`${name}-${width}-${theme}-dates.png`)});await p.keyboard.press('Enter');check(!await toggle.evaluate(e=>e.parentElement.open),'keyboard close')}
   }
   if(!baseline){const audit=await auditRegion();violations=audit.violations;incomplete=audit.incomplete;check(!violations.length,'axe violations '+violations.join(','))}
   results.push({name,width,theme,initial,focused,scrolled,reached,details,incomplete,violations,expandedAudit})
  }finally{await t.ctx.close()}
 }
 }finally{fs.writeFileSync(path.join(out,`results-${name}.json`),JSON.stringify({name,checks,failures,results},null,2));console.log(name,{checks,failures})}
}
module.exports={runHorizontalScroll}
