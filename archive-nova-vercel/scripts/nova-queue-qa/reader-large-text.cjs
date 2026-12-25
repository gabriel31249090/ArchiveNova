// Normal Reader Pro controls, local fictional chapters only; no native zoom claim.
const fs=require('node:fs'),path=require('node:path'),axe=require('axe-core')
async function runReaderLargeText(open,ready){
 const baseline=process.env.NOVA_QA_BASELINE==='1',out=process.env.NOVA_QA_RESULTS||'/tmp/nova-reader-large-text',rows=[]
 let checks=0,failures=0
 const check=(ok,label)=>{checks++;if(!ok){failures++;console.log('Failure:',label);if(!baseline)throw Error(label)}}
 fs.mkdirSync(out,{recursive:true})
 try{
 for(const theme of ['light','dark'])for(const width of [320,390,768,1366]){
  const t=await open(width,theme),p=t.p
  try{
   await p.setViewportSize({width,height:width===768?1024:width<768?844:768});await ready(t)
   const controls=p.locator('.reader-pro-controls'),buttons=controls.locator('button'),panel=p.locator('.reader-pro-panel'),paper=p.locator('.public-chapter-paper'),prose=p.locator('.public-reader-rich')
   await buttons.nth(2).click();await panel.waitFor()
   // Use the real increase-font control (13 increments from default 19px).
   for(let i=0;i<13;i++)await buttons.nth(1).click()
   await p.waitForFunction(()=>getComputedStyle(document.querySelector('.public-reader-rich')).fontSize==='32px')
   await panel.locator('label').filter({hasText:/^Fonte/}).locator('select').selectOption('MONO')
   const spacing=panel.locator('label').filter({hasText:/^Espaçamento/}).locator('input');await spacing.focus();await p.keyboard.press('End')
   const range=panel.locator('label').filter({hasText:/^Largura/}).locator('input');await range.focus();await p.keyboard.press('End')
   await p.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('.public-reader-rich')).lineHeight)>=76)
   await p.waitForTimeout(350)
   await panel.locator('label').filter({hasText:/^Tema/}).locator('select').selectOption(theme==='light'?'LIGHT':'DARK')
   await p.waitForFunction(t=>document.querySelector('.public-reader-page').classList.contains('reader-theme-'+t),theme);await p.waitForTimeout(400)
   const measure=()=>prose.evaluate(e=>{const r=e.getBoundingClientRect(),paper=e.closest('.public-chapter-paper').getBoundingClientRect(),bad=[];for(const node of e.querySelectorAll('p,h2,h3,a')){const range=document.createRange();range.selectNodeContents(node);for(const b of range.getClientRects())if(b.width>0&&(b.left<r.left-1||b.right>r.right+1))bad.push({tag:node.tagName,text:node.textContent.slice(0,55),left:Math.round(b.left),right:Math.round(b.right)})}return{width:innerWidth,doc:document.documentElement.scrollWidth,proseWidth:r.width,proseScroll:e.scrollWidth,proseClient:e.clientWidth,paperLeft:paper.left,paperRight:paper.right,font:getComputedStyle(e).fontSize,line:getComputedStyle(e).lineHeight,bad}})
   const result=await measure(),name=width+'-'+theme
   await p.screenshot({path:path.join(out,name+'-settings.png')})
   await prose.scrollIntoViewIfNeeded();await p.evaluate(()=>{const r=document.querySelector('.public-reader-rich').getBoundingClientRect();scrollBy(0,r.top-150)});await p.waitForTimeout(200);await p.screenshot({path:path.join(out,name+'-chapter.png')})
   check(result.font==='32px',name+' max text size');check(parseFloat(result.line)>=76,name+' max line spacing');check(result.doc<=width+1,name+' document overflow '+JSON.stringify(result));check(result.proseScroll<=result.proseClient+1&&result.bad.length===0,name+' prose overflow '+JSON.stringify(result));check(result.paperLeft>=0&&result.paperRight<=width+1,name+' paper width')
   check(await buttons.nth(0).getAttribute('aria-label')==='Diminuir tamanho do texto',name+' decrease label');check(await buttons.nth(1).getAttribute('aria-label')==='Aumentar tamanho do texto',name+' increase label');check(await buttons.nth(2).getAttribute('aria-expanded')==='true',name+' expanded state')
   if(!baseline){
    for(let i=0;i<3;i++)check(await buttons.nth(i).evaluate(e=>{const r=e.getBoundingClientRect();return r.width>=44&&r.height>=44}),name+' touch target '+i)
    check(await buttons.nth(2).getAttribute('aria-controls')===await panel.getAttribute('id'),name+' preferences linkage')
    check((await prose.innerText()).includes('constelacaointergalacticabibliotecariaextradimensional')&&(await prose.innerText()).includes('ReferenciaLiterariaDaBibliotecaDasConstelacoesMaisDistantes'),name+' original text intact')
    // The reader color scheme is independent of the website's palette.
    const themeSelect=panel.locator('label').filter({hasText:/^Tema/}).locator('select')
    for(const readingTheme of ['LIGHT','DARK','SEPIA']){
     await themeSelect.selectOption(readingTheme);await p.waitForFunction(t=>document.querySelector('.public-reader-page').classList.contains('reader-theme-'+t.toLowerCase()),readingTheme);await p.waitForTimeout(300)
     const contrast=await prose.evaluate(e=>{
      const rgb=color=>{const m=color.match(/[\d.]+/g);return m.slice(0,3).map(Number)},lum=color=>rgb(color).map(x=>{const c=x/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4}).reduce((n,c,i)=>n+c*[.2126,.7152,.0722][i],0),ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05),bg=getComputedStyle(e.closest('.public-chapter-paper')).backgroundColor;return{prose:ratio(getComputedStyle(e).color,bg),link:ratio(getComputedStyle(e.querySelector('a')).color,bg)}
     });check(contrast.prose>=4.5&&contrast.link>=4.5,name+' '+readingTheme+' contrast '+JSON.stringify(contrast))
    }
    await themeSelect.selectOption(theme==='light'?'LIGHT':'DARK')
   }
   await buttons.nth(2).click();await panel.waitFor({state:'hidden'});check(await buttons.nth(2).getAttribute('aria-expanded')==='false',name+' collapsed state')
   await buttons.nth(0).click();await p.waitForFunction(()=>getComputedStyle(document.querySelector('.public-reader-rich')).fontSize==='31px');check(await prose.evaluate(e=>getComputedStyle(e).fontSize)==='31px',name+' decrease works')
   let audit=null;if(!baseline){await p.evaluate(axe.source);audit=await paper.evaluate(async e=>{const a=await window.axe.run(e,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});return{violations:a.violations.map(v=>v.id),incomplete:a.incomplete.reduce((n,v)=>n+v.nodes.length,0)}});check(!audit.violations.length,name+' axe '+audit.violations.join(','))}
   rows.push({theme,width,result,audit})
  }finally{await t.ctx.close()}
 }
 }finally{fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({checks,failures,rows},null,2));console.log('Reader large text',{checks,failures})}
}
module.exports={runReaderLargeText}
