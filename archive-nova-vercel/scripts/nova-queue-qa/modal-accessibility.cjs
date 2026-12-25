// Inspect only the synthetic active dialog; this is not a screen-reader audit.
const axe=require('axe-core')
async function auditModal(page,locator,state){
 await page.evaluate(axe.source)
 const result=await locator.evaluate(async panel=>{const report=await window.axe.run(panel,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return {violations:report.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:report.incomplete.reduce((n,v)=>n+v.nodes.length,0)}})
 console.log(JSON.stringify({state,viewport:page.viewportSize(),...result}))
 return result.violations.length
}
module.exports={auditModal}
