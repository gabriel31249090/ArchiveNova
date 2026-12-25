/** Local device/account colors; fixture asserts no color values reach backend. */
const {chromium}=require('playwright'),{spawn}=require('node:child_process'),{createServer}=require('node:http'),assert=require('node:assert/strict'),root=require('node:path').resolve(__dirname,'../..')
const origin='http://127.0.0.1:3109',db='http://127.0.0.1:3119',a='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
const user=id=>({id,email:'qa@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:new Date(0).toISOString()})
const tok=id=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:db+'/auth/v1'})).toString('base64url'),'qa-only'].join('.')
const tokens={[a]:tok(a),[b]:tok(b)},session=id=>({access_token:tokens[id],refresh_token:'qa-only',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',expires_in:3600,user:user(id)}),cookie=id=>'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url')
let checks=0,backend=[]
const eq=(x,y)=>{assert.deepEqual(x,y);checks++}
const stub=createServer(async(req,res)=>{
 const p=new URL(req.url,db).pathname,auth=req.headers.authorization||'',actor=Object.keys(tokens).find(id=>auth.includes(tokens[id]))||null
 res.setHeader('access-control-allow-origin',origin);res.setHeader('access-control-allow-headers','*');res.setHeader('access-control-allow-methods','GET,POST,OPTIONS,HEAD');res.setHeader('content-type','application/json')
 const chunks=[];for await(const c of req)chunks.push(c);backend.push(req.url+Buffer.concat(chunks).toString())
 const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
 if(req.method==='OPTIONS')return send(200,{})
 if(p.endsWith('/auth/v1/user'))return actor?send(200,user(actor)):send(401,{message:'No test account'})
 if(p.endsWith('/platform_public_settings')||p.endsWith('/public_feature_flags'))return send(200,{})
 return send(200,[])
})
const contrast=(a,b)=>{const lum=h=>{if(/^#[0-9a-f]{3}$/i.test(h))h='#'+Array.from(h.slice(1),x=>x+x).join('');const rgb=h.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]};const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
async function main(){
 let app,browser
 try{
  await new Promise(ok=>stub.listen(3119,'127.0.0.1',ok))
  app=spawn(process.execPath,[root+'/node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3109'],{cwd:root,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'})
  for(let i=0;i<60;i++){try{if((await fetch(origin)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})})
  async function open(w){const ctx=await browser.newContext({viewport:{width:w,height:900},serviceWorkers:'block',reducedMotion:'reduce'});await ctx.route('**/*',r=>[origin,db].includes(new URL(r.request().url()).origin)?r.continue():r.abort());const p=await ctx.newPage();await p.goto(origin+'/settings/appearance');await p.getByRole('heading',{name:'Suas cores'}).waitFor();return {ctx,p}}
  async function change(t,id){await t.ctx.clearCookies();if(id)await t.ctx.addCookies([{name:'sb-127-auth-token',value:cookie(id),url:origin,sameSite:'Lax'}]);await t.p.evaluate(v=>{const c=new BroadcastChannel('sb-127-auth-token');c.postMessage({event:v?'SIGNED_IN':'SIGNED_OUT',session:v});c.close()},id?session(id):null)}
  const primary=t=>t.p.getByLabel('Cor principal',{exact:false}),secondary=t=>t.p.getByLabel('Cor secundária',{exact:false}),toggle=t=>t.p.getByRole('checkbox',{name:'Usar minhas cores'}),gradient=t=>t.p.getByRole('checkbox',{name:'Gradiente suave nos botões'})
  async function apply(t,color1,color2){await toggle(t).check();await gradient(t).check();await primary(t).fill(color1);await secondary(t).fill(color2);await t.p.getByRole('button',{name:'Aplicar cores'}).click();await t.p.waitForFunction(()=>document.documentElement.dataset.novaCustomGradient==='true')}
  async function mode(t,v){await t.p.getByRole('group',{name:'Modo de cor'}).getByRole('button',{name:v,exact:true}).click()}
  async function palette(t,v){await t.p.getByRole('group',{name:'Paletas de cor'}).getByRole('button',{name:new RegExp(v)}).click()}
  async function verify(t){
   const c=await t.p.locator('html').evaluate(el=>{const s=getComputedStyle(el);return Object.fromEntries(['--bg','--surface','--surface-2','--accent','--accent-2','--accent-fill','--accent-fill-hover'].map(k=>[k,s.getPropertyValue(k).trim()]))})
   for(const bg of ['--bg','--surface','--surface-2']){assert(contrast(c['--accent'],c[bg])>=4.5);checks++;assert(contrast(c['--accent-2'],c[bg])>=4.5);checks++}
   for(const fill of ['--accent-fill','--accent-fill-hover']){assert(contrast(c[fill],'#ffffff')>=4.5);checks++}
   eq(await t.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true)
   const btn=await t.p.getByRole('button',{name:'Aplicar cores'}).evaluate(el=>getComputedStyle(el).backgroundImage);assert(btn.includes('linear-gradient'));checks++
  }
  for(const w of [320,390,1366]){
   const t=await open(w);eq(await toggle(t).isChecked(),false)
   await palette(t,'Aero Cristal');await apply(t,'#ffffff','#ffff00');await verify(t)
   await mode(t,'Escuro');await verify(t)
   await palette(t,'Alto contraste');eq(await t.p.locator('html').getAttribute('data-nova-custom-gradient'),null)
   await palette(t,'Lavanda');await verify(t)
   await t.p.reload();await t.p.getByRole('heading',{name:'Suas cores'}).waitFor();await t.p.waitForFunction(()=>document.documentElement.dataset.novaCustomGradient==='true');eq(await primary(t).inputValue(),'#ffffff')
   await t.p.getByRole('button',{name:'Remover cores próprias'}).click();eq(await t.p.locator('html').getAttribute('data-nova-custom-accent'),null)
   await mode(t,'Claro');await apply(t,'#1357ad','#d6268f');await verify(t)
   if(w===390){await t.p.addScriptTag({content:require('axe-core').source});const scan=await t.p.evaluate(()=>axe.run('.nova-appearance-page',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}}));eq(scan.violations.map(v=>v.id),[])}
   if(process.env.NOVA_QA_SCREENSHOTS){require('node:fs').mkdirSync(process.env.NOVA_QA_SCREENSHOTS,{recursive:true});await t.p.locator('.nova-color-custom-panel').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/custom-'+w+'.png'});await t.p.locator('.nova-appearance-hero').screenshot({path:process.env.NOVA_QA_SCREENSHOTS+'/preview-'+w+'.png'})}
   await change(t,a);await toggle(t).waitFor();await t.p.waitForFunction(()=>!document.documentElement.dataset.novaCustomAccent&&!document.querySelector('.nova-color-custom-toggle input').checked);eq(await toggle(t).isChecked(),false)
   await apply(t,'#116b72','#aa3322');await verify(t)
   await change(t,b);await t.p.waitForFunction(()=>!document.documentElement.dataset.novaCustomAccent&&!document.querySelector('.nova-color-custom-toggle input').checked);eq(await toggle(t).isChecked(),false)
   await change(t,a);await t.p.waitForFunction(()=>document.documentElement.dataset.novaCustomAccent==='true'&&document.querySelector('.nova-color-fields input').value==='#116b72');eq(await primary(t).inputValue(),'#116b72')
   await change(t,null);await t.p.waitForFunction(()=>document.documentElement.dataset.novaCustomAccent==='true');await t.p.waitForFunction(()=>document.querySelector('.nova-color-fields input').value==='#1357ad');eq(await primary(t).inputValue(),'#1357ad')
   await t.p.evaluate(()=>{localStorage.setItem('archiveNovaCustomColors:v1',JSON.stringify({enabled:true,primary:'url(https://example.invalid)',secondary:'#000000',gradient:true}));window.dispatchEvent(new Event('archive-nova:appearance-change'))})
   await t.p.waitForFunction(()=>!document.documentElement.dataset.novaCustomAccent&&!document.querySelector('.nova-color-custom-toggle input').checked);eq(await toggle(t).isChecked(),false)
   await t.p.getByRole('button',{name:'Restaurar padrão'}).click();eq(await t.p.locator('html').getAttribute('data-nova-palette'),'classic');eq(await t.p.locator('html').getAttribute('data-nova-custom-accent'),null)
   await t.ctx.close()
  }
  for(const color of ['#1357ad','#d6268f','#116b72','#aa3322'])eq(backend.some(x=>x.includes(color)),false)
 }finally{await browser?.close();app?.kill();stub.close();console.log('Custom color browser assertions:',checks)}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
