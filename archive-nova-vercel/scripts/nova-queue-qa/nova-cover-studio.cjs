const {chromium}=require('playwright'),{spawn}=require('node:child_process'),assert=require('node:assert/strict'),{mkdirSync,readFileSync}=require('node:fs'),root=require('node:path').resolve(__dirname,'../..'),path=require('node:path')
const {mkdtempSync,writeFileSync,rmSync}=require('node:fs'),{tmpdir}=require('node:os'),{deflateSync}=require('node:zlib')
const fixtureDir=mkdtempSync(path.join(tmpdir(),'nova-cover-fixtures-'))
function crc32(buf){let c=0xffffffff;for(const x of buf){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^(0xedb88320&-(c&1))}return (c^0xffffffff)>>>0}
function chunk(type,data){const name=Buffer.from(type),n=Buffer.alloc(4),crc=Buffer.alloc(4);n.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([name,data])));return Buffer.concat([n,name,data,crc])}
function makeFixture(name,base,accent){
 const w=1600,h=2400,raw=Buffer.alloc((w*3+1)*h),header=Buffer.alloc(13);header.writeUInt32BE(w,0);header.writeUInt32BE(h,4);header[8]=8;header[9]=2
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*(w*3+1)+1+x*3,r=Math.hypot((x-w/2)/w,(y-h/2)/h),shade=(Math.floor(r*90)%4===0||r<.12)?accent:base;raw[i]=shade[0];raw[i+1]=shade[1];raw[i+2]=shade[2]}
 writeFileSync(path.join(fixtureDir,name+'.png'),Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]))
}
makeFixture('front',[23,39,63],[157,116,154]);makeFixture('back',[45,33,58],[194,161,104])
const axe=require('axe-core'),origin='http://127.0.0.1:3109',output=process.env.NOVA_QA_SCREENSHOTS||'/tmp/nova-cover-tests'
let checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const pngSize=file=>{const b=readFileSync(file);assert.equal(b.slice(0,8).toString('hex'),'89504e470d0a1a0a');return [b.readUInt32BE(16),b.readUInt32BE(20)]}
;(async()=>{
 mkdirSync(output,{recursive:true})
 const app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
 let browser
 try{
  for(let i=0;i<40;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  const uiMode=process.env.NOVA_QA_COVER_POLISH==='1'
  for(const [width,locale,theme] of uiMode?[[320,'en','dark'],[390,'pt-BR','light'],[768,'en','light'],[1366,'pt-BR','dark']]:[[320,'pt-BR','light'],[390,'pt-BR','light'],[1366,'pt-BR','light']]){
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',acceptDownloads:true,reducedMotion:'reduce'})
   let outside=0;await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();outside++;return r.abort()})
   await ctx.addInitScript(({locale,theme})=>{localStorage.setItem('archive-nova:ui-locale:v1',locale);localStorage.setItem('archiveNovaTheme',theme)},{locale,theme});const p=await ctx.newPage();let errors=[];p.on('pageerror',e=>errors.push(e.message))
   if(uiMode){
    await p.goto(origin+'/cover-studio');const tr=(pt,en)=>locale==='en'?en:pt,studio=p.locator('.nova-cover-studio')
    await studio.getByRole('textbox',{name:tr('Título','Title'),exact:true}).fill('The Archive of Stars — QA')
    for(const [name,target] of [[tr('Editar capa','Edit cover'),'#cover-design-heading'],[tr('Ver prévia','View preview'),'#cover-preview-heading'],[tr('Exportar','Export'),'#cover-export-heading']]){const a=studio.locator('.nova-cover-jump').getByRole('link',{name,exact:true});eq(await a.getAttribute('href'),target);eq((await a.boundingBox()).height>=44,true)}
    await studio.getByLabel(tr('Imagem da capa','Front cover image'),{exact:true}).setInputFiles(path.join(fixtureDir,'front.png'))
    await studio.getByRole('status').filter({hasText:tr('Resolução adequada','Resolution is adequate')}).waitFor()
    await studio.getByLabel(tr('Imagem da contracapa','Back cover image'),{exact:true}).setInputFiles(path.join(fixtureDir,'back.png'))
    await studio.locator('.nova-cover-art small').nth(1).waitFor()
    const front=studio.locator('canvas.front'),back=studio.locator('canvas.back'),spine=studio.locator('canvas.spine'),angle=studio.getByRole('slider',{name:new RegExp(tr('Girar livro','Rotate book'))})
    const pixels=await front.evaluate(c=>c.toDataURL())
    await studio.getByRole('button',{name:tr('Arte plana','Flat artwork'),exact:true}).click()
    eq(await studio.getByRole('button',{name:tr('Arte plana','Flat artwork'),exact:true}).getAttribute('aria-pressed'),'true')
    eq(await angle.isDisabled(),true);eq(await front.isVisible(),true);eq(await back.isVisible(),false)
    eq(await front.evaluate(c=>getComputedStyle(c).transform),'none');eq(await front.evaluate(c=>c.toDataURL()),pixels)
    if(process.env.NOVA_QA_SCREENSHOTS)await studio.locator('.nova-cover-stage').screenshot({path:path.join(output,'flat-front-'+width+'-'+theme+'.png')})
    await studio.getByRole('button',{name:tr('Contracapa','Back cover'),exact:true}).click();eq(await front.isVisible(),false);eq(await back.isVisible(),true);eq(await back.evaluate(c=>getComputedStyle(c).transform),'none')
    if(process.env.NOVA_QA_SCREENSHOTS)await studio.locator('.nova-cover-stage').screenshot({path:path.join(output,'flat-back-'+width+'-'+theme+'.png')})
    await studio.getByRole('button',{name:tr('Lombada','Spine'),exact:true}).click();eq(await spine.isVisible(),true);eq(await front.isVisible(),false);eq(await back.isVisible(),false)
    await studio.getByRole('button',{name:'3D',exact:true}).click();eq(await angle.isEnabled(),true)
    await studio.getByRole('button',{name:tr('Contracapa','Back cover'),exact:true}).click();eq(await studio.locator('.nova-cover-model').evaluate(e=>e.style.getPropertyValue('--cover-angle')),'180deg')
    await studio.getByRole('button',{name:tr('Capa','Front cover'),exact:true}).click()
    await studio.getByRole('combobox',{name:tr('Resolução da capa','Cover resolution'),exact:true}).selectOption('2')
    eq(await studio.locator('.nova-cover-art small').first().innerText(), '1600 × 2400 px · '+tr('Resolução baixa para esta exportação','Below selected export resolution'))
    await studio.getByRole('combobox',{name:tr('Resolução da capa','Cover resolution'),exact:true}).selectOption('1')
    eq(await studio.locator('.nova-cover-art small').first().innerText(), '1600 × 2400 px · '+tr('Resolução adequada para esta exportação','Adequate for selected export resolution'))
    eq(await studio.getByRole('textbox',{name:tr('Título','Title'),exact:true}).inputValue(),'The Archive of Stars — QA')
    eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
    await p.addScriptTag({content:axe.source});const report=await p.evaluate(()=>axe.run('.nova-cover-studio',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));console.log(JSON.stringify({width,theme,violations:report.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),incomplete:report.incomplete.length}));eq(report.violations.length,0)
    if(process.env.NOVA_QA_SCREENSHOTS){await p.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0)});await p.screenshot({path:path.join(output,'cover-polish-'+width+'-'+theme+'.png')});await studio.locator('.nova-cover-stage').screenshot({path:path.join(output,'3d-'+width+'-'+theme+'.png')})}
    eq(errors.length,0);eq(outside,0);await ctx.close();continue
   }
   await p.goto(origin+'/cover-studio');await p.getByRole('heading',{name:'Crie a capa da sua história.'}).waitFor()
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   await p.getByRole('textbox',{name:'Título',exact:true}).fill('O Arquivo das Estrelas')
   await p.getByRole('textbox',{name:'Autor',exact:true}).fill('Autor QA')
   await p.getByRole('textbox',{name:'Sinopse da contracapa'}).fill('Uma história fictícia de teste da criação de capas.')
   const original=await p.locator('canvas.front').evaluate(c=>c.toDataURL())
   await p.getByLabel('Imagem da capa').setInputFiles({name:'invalido.png',mimeType:'image/png',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')})
   await p.getByRole('status').filter({hasText:'não corresponde'}).waitFor()
   const png=readFileSync(path.join(fixtureDir,'front.png')),animated=Buffer.concat([png.subarray(0,33),chunk('acTL',Buffer.from([0,0,0,2,0,0,0,0])),png.subarray(33)])
   await p.getByLabel('Imagem da capa').setInputFiles({name:'animado.png',mimeType:'image/png',buffer:animated});await p.getByRole('status').filter({hasText:'APNG'}).waitFor();checks++
   const webp=Buffer.alloc(26);webp.write('RIFF',0);webp.writeUInt32LE(18,4);webp.write('WEBP',8);webp.write('ANIM',12);webp.writeUInt32LE(6,16)
   await p.getByLabel('Imagem da capa').setInputFiles({name:'animado.webp',mimeType:'image/webp',buffer:webp});await p.getByRole('status').filter({hasText:'WebP'}).waitFor();checks++
   for(const [name,mime] of [['a.gif','image/gif'],['a.mp4','video/mp4']]){await p.getByLabel('Imagem da capa').setInputFiles({name,mimeType:mime,buffer:Buffer.alloc(20)});await p.getByRole('status').filter({hasText:'vídeos e GIFs não são aceitos'}).waitFor();checks++}

   const oversizedHeader=readFileSync(path.join(fixtureDir,'front.png'));oversizedHeader.writeUInt32BE(7000,16);await p.getByLabel('Imagem da capa').setInputFiles({name:'oversize-header.png',mimeType:'image/png',buffer:oversizedHeader});await p.getByRole('status').filter({hasText:'Dimensão da imagem acima do limite'}).waitFor();checks++
   await p.getByLabel('Imagem da capa').setInputFiles(path.join(fixtureDir,'front.png'));await p.getByRole('status').filter({hasText:'Resolução adequada'}).waitFor()
   assert.notEqual(await p.locator('canvas.front').evaluate(c=>c.toDataURL()),original);checks++
   await p.getByLabel('Imagem da contracapa').setInputFiles(path.join(fixtureDir,'back.png'));await p.getByRole('status').filter({hasText:'Resolução adequada'}).waitFor()
   await p.getByRole('button',{name:'Contracapa',exact:true}).click();eq(await p.locator('.nova-cover-model').evaluate(e=>e.style.getPropertyValue('--cover-angle')),'180deg');eq(await p.locator('.nova-cover-face.front').evaluate(e=>getComputedStyle(e).visibility),'hidden');eq(await p.locator('.nova-cover-face.back').evaluate(e=>getComputedStyle(e).visibility),'visible')
   await p.getByRole('slider',{name:/Girar livro/}).press('End');eq(await p.locator('.nova-cover-model').evaluate(e=>e.style.getPropertyValue('--cover-angle')),'360deg');eq(await p.locator('.nova-cover-face.front').evaluate(e=>getComputedStyle(e).visibility),'visible');eq(await p.locator('.nova-cover-face.back').evaluate(e=>getComputedStyle(e).visibility),'hidden')
   await p.getByRole('button',{name:'Capa',exact:true}).click();eq(await p.locator('.nova-cover-model').evaluate(e=>e.style.getPropertyValue('--cover-angle')),'0deg')
   await p.getByRole('combobox',{name:'Enquadramento da arte'}).selectOption('contain');eq(await p.getByRole('combobox',{name:'Enquadramento da arte'}).inputValue(),'contain');await p.getByRole('combobox',{name:'Enquadramento da arte'}).selectOption('cover')
   await p.getByText('Modo CSS seguro · medidas e estilo',{exact:true}).click()
   const css=p.getByRole('textbox',{name:'CSS da capa'}),canonical=await css.inputValue()
   const changed=canonical.replace('--nova-cover-pattern: solid;','--nova-cover-pattern: rings;').replace('--nova-cover-background: #55364d;','--nova-cover-background: #124563;').replace('--nova-cover-border: thin;','--nova-cover-border: double;')
   await css.fill(changed);await p.getByRole('button',{name:'Validar e aplicar CSS'}).click();await p.getByRole('status').filter({hasText:'nenhum código executado'}).waitFor()
   eq(await p.getByRole('combobox',{name:'Padrão',exact:true}).inputValue(),'rings');eq(await p.getByLabel('Cor do revestimento').inputValue(),'#124563')
   for(const attack of [changed.replace('#124563','url(https://example.invalid/x)'),changed+'body{display:none}',changed.replace('  --nova-cover-pattern: rings;','  --nova-cover-pattern: rings;\n  --nova-cover-pattern: gradient;'),changed.replace('serif','javascript:alert(1)'), '@import "https://example.invalid/x";'+changed,changed.replace('--nova-cover-width: 1600px;','--nova-cover-width: 9999px;')]){
    await css.fill(attack);await p.getByRole('button',{name:'Validar e aplicar CSS'}).click();eq(await p.getByLabel('Cor do revestimento').inputValue(),'#124563')
   }
   await p.getByLabel('Importar arquivo CSS').setInputFiles({name:'capa.css',mimeType:'text/css',buffer:Buffer.from(canonical.replace('--nova-cover-pattern: solid;','--nova-cover-pattern: gradient;'))})
   await p.getByRole('status').filter({hasText:'nenhum código executado'}).waitFor();eq(await p.getByRole('combobox',{name:'Padrão',exact:true}).inputValue(),'gradient')
   if(width===1366){const [d]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Exportar CSS'}).click()]);const file=path.join(output,d.suggestedFilename());await d.saveAs(file);assert(readFileSync(file,'utf8').includes('--nova-cover-pattern: gradient;'));checks++}
   if(width===390){await p.addScriptTag({content:axe.source});const report=await p.evaluate(async()=>await axe.run('.nova-cover-css',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));eq(report.violations.length,0)}
   if(width===1366||width===390)await p.locator('.nova-cover-css').screenshot({path:path.join(output,'cover-css-'+width+'.png')})
   await p.getByText('Modo CSS seguro · medidas e estilo',{exact:true}).click()

   if(width===1366){
    for(const [name,expected] of [['PNG capa',[1600,2400]],['PNG contracapa',[1600,2400]],['PNG lombada',[200,2400]],['Exportar arte completa',[3400,2400]]]){
     const [d]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name,exact:true}).click()]);const file=path.join(output,d.suggestedFilename());await d.saveAs(file);assert.deepEqual(pngSize(file),expected);checks++
    }
   }
   if(width===1366){await p.getByRole('combobox',{name:'Resolução da capa'}).selectOption('2');const [d]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'PNG capa',exact:true}).click()]);const file=path.join(output,d.suggestedFilename());await d.saveAs(file);assert.deepEqual(pngSize(file),[2400,3600]);checks++}
   await p.getByRole('combobox',{name:'Resolução da capa'}).selectOption('0');await p.getByText('1700 × 1200 px',{exact:true}).waitFor()
   await p.getByRole('combobox',{name:'Resolução da capa'}).selectOption('1')
   await p.getByRole('checkbox',{name:'Sobrepor título e texto na arte importada'}).uncheck()
   const unlabelled=await p.locator('canvas.front').evaluate(c=>c.toDataURL());assert.notEqual(unlabelled,original);checks++
   await p.getByRole('checkbox',{name:'Sobrepor título e texto na arte importada'}).check()
   if(width===390){await p.addScriptTag({content:axe.source});const report=await p.evaluate(async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}}));if(report.violations.length)console.error(JSON.stringify(report.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))));eq(report.violations.length,0)}
   await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:path.join(output,'cover-'+width+'.png')})
   await p.locator('.nova-cover-preview-panel').scrollIntoViewIfNeeded();await p.locator('.nova-cover-preview-panel').screenshot({path:path.join(output,'cover-preview-'+width+'.png')})
   await p.getByRole('button',{name:'Remover imagem da capa'}).click();await p.getByRole('status').filter({hasText:'Imagem removida'}).waitFor()
   eq(await p.getByRole('button',{name:'Remover imagem da capa'}).count(),0);eq(errors.length,0);eq(outside,0)
   await ctx.close()
  }
  console.log('Nova Cover Studio assertions:',checks)
 }finally{await browser?.close();app.kill();rmSync(fixtureDir,{recursive:true,force:true})}
})().catch(e=>{console.error(e.stack);process.exitCode=1})
