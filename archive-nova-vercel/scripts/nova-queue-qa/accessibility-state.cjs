// Optional axe-core checks within existing synthetic authenticated browser journeys.
// Results contain only selectors and rule metadata; no screenshots or form values.
const {appendFileSync}=require('node:fs')
const axe=require('axe-core')
async function auditAccessibilityState(page,state){
 const output=process.env.NOVA_QA_AXE_RESULTS
 if(!output)return
 await page.evaluate(axe.source)
 const previous=await page.evaluate(()=>document.documentElement.dataset.theme)
 try{
  for(const theme of ['light','dark']){
   await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme)
   await page.waitForTimeout(300)
   const report=await page.evaluate(async()=>window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}))
   appendFileSync(output,JSON.stringify({state,viewport:page.viewportSize(),url:new URL(page.url()).pathname,theme,axeVersion:axe.version,violations:report.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:report.incomplete.map(v=>({id:v.id,nodes:v.nodes.length})),passes:report.passes.length})+'\n')
  }
 }finally{await page.evaluate(theme=>{if(theme)document.documentElement.dataset.theme=theme;else delete document.documentElement.dataset.theme},previous)}
}
module.exports={auditAccessibilityState}
