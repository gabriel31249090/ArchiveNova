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
  for(const width of [320,390,1366]){
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',acceptDownloads:true,reducedMotion:'reduce'})
   let outside=0;await ctx.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();outside++;return r.abort()})
   const p=await ctx.newPage();let errors=[];p.on('pageerror',e=>errors.push(e.message))
   await p.goto(origin+'/cover-studio');await p.getByRole('heading',{name:'Crie a capa da sua história.'}).waitFor()
   eq(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   await p.getByRole('textbox',{name:'Título',exact:true}).fill('O Arquivo das Estrelas')
   await p.getByRole('textbox',{name:'Autor',exact:true}).fill('Autor QA')
   await p.getByRole('textbox',{name:'Sinopse da contracapa'}).fill('Uma história fictícia de teste da criação de capas.')
   const original=await p.locator('canvas.front').evaluate(c=>c.toDataURL())
   await p.getByLabel('Imagem da capa').setInputFiles({name:'invalido.png',mimeType:'image/png',buffer:Buffer.from('<svg/>')})
   await p.getByRole('status').filter({hasText:'não corresponde'}).waitFor()
   await p.getByLabel('Imagem da capa').setInputFiles(path.join(fixtureDir,'front.png'));await p.getByRole('status').filter({hasText:'Resolução adequada'}).waitFor()
   assert.notEqual(await p.locator('canvas.front').evaluate(c=>c.toDataURL()),original);checks++
   await p.getByLabel('Imagem da contracapa').setInputFiles(path.join(fixtureDir,'back.png'));await p.getByRole('status').filter({hasText:'Resolução adequada'}).waitFor()
   await p.getByRole('button',{name:'Contracapa',exact:true}).click();eq(await p.locator('.nova-cover-model').evaluate(e=>e.style.getPropertyValue('--cover-angle')),'180deg')
   await p.getByRole('slider',{name:/Girar livro/}).press('End');eq(await p.locator('.nova-cover-model').evaluate(e=>e.style.getPropertyValue('--cover-angle')),'360deg')
   await p.getByRole('button',{name:'Capa',exact:true}).click();eq(await p.locator('.nova-cover-model').evaluate(e=>e.style.getPropertyValue('--cover-angle')),'0deg')
   await p.getByRole('combobox',{name:'Enquadramento da arte'}).selectOption('contain');eq(await p.getByRole('combobox',{name:'Enquadramento da arte'}).inputValue(),'contain');await p.getByRole('combobox',{name:'Enquadramento da arte'}).selectOption('cover')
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
