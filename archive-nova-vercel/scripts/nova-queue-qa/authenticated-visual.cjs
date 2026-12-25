// Test-only helper. Existing route fixtures own all synthetic identity/backend setup.
const fs=require('node:fs'),path=require('node:path'),axe=require('axe-core'),assert=require('node:assert/strict')
async function runAuthenticatedVisual(name,cases,options={}){
 const out=process.env.NOVA_QA_SCREENSHOTS
 if(!out)throw Error('Set a local screenshot directory')
 fs.mkdirSync(out,{recursive:true})
 const results=[]
 const widths=process.env.NOVA_QA_TABLET==='1'?[768,1024]:[320,390,1366]
 for(const theme of ['light','dark'])for(const width of widths)for(const spec of cases){
  const t=await spec.open(width,theme),page=t.p
  try{
   // Existing fixture journeys start at their standard height; exercise the
   // actual tablet aspect ratio (including responsive resize) before capture.
   if(process.env.NOVA_QA_TABLET==='1')await page.setViewportSize({width,height:width===768?1024:768})
   await spec.ready(t)
   const capture=async(state)=>{
    await page.evaluate(axe.source)
    const result=await page.evaluate(async()=>{
     const layout={width:innerWidth,scroll:document.documentElement.scrollWidth,theme:document.documentElement.dataset.theme,text:document.body.innerText.trim().length}
     const overflow=[...document.querySelectorAll('body *')].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.right>innerWidth+2&&getComputedStyle(el).position!=='fixed'}).slice(0,12).map(el=>({tag:el.tagName,cls:typeof el.className==='string'?el.className.slice(0,110):'',right:Math.round(el.getBoundingClientRect().right)}))
     const audit=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})
     return {layout,overflow,audit}
    })
    const file=theme+'-'+width+'-'+spec.name+'-'+state+'.png'
    await page.screenshot({path:path.join(out,file),animations:'disabled'})
    results.push({surface:spec.name,state,theme,width,viewport:page.viewportSize(),file,layout:result.layout,overflow:result.overflow,violations:result.audit.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:result.audit.incomplete.reduce((n,v)=>n+v.nodes.length,0)})
   }
   await capture('opened')
   if(spec.extra)for(const [state,action] of spec.extra){await action(t);await capture(state)}
  }finally{await t.ctx.close()}
 }
 if(options.check)options.check()
 assert(results.every(r=>r.layout.theme===r.theme&&r.layout.text>0),'wrong theme or empty body')
 fs.writeFileSync(path.join(out,'results-'+name+'.json'),JSON.stringify({scope:'local synthetic account; no real mutations; empty fixtures are not feature validation',results},null,2))
 console.log(JSON.stringify({suite:name,views:results.length,violations:results.filter(r=>r.violations.length).length,overflow:results.filter(r=>r.layout.scroll>r.width+1).length,rules:[...new Set(results.flatMap(r=>r.violations.map(v=>v.id)))]}))
}
module.exports={runAuthenticatedVisual}
