// Explicit QA engines only; the default Chromium runner remains unchanged.
const playwright=require('playwright')
const {createServer}=require('node:https')
const {request}=require('node:http')
const {mkdtempSync,readFileSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {execFileSync}=require('node:child_process')
const name=process.env.NOVA_QA_BROWSER||'chromium'
if(!['chromium','firefox','webkit'].includes(name))throw new Error('Unsupported QA browser engine')
const browserOptions={headless:true,timeout:25000}
if(name==='chromium'&&process.env.CHROMIUM_EXECUTABLE)browserOptions.executablePath=process.env.CHROMIUM_EXECUTABLE
// Explicit path may select Playwright's bundled headless WPE runtime on Linux.
if(name==='webkit'&&process.env.NOVA_QA_WEBKIT_EXECUTABLE)browserOptions.executablePath=process.env.NOVA_QA_WEBKIT_EXECUTABLE
// WebKit obeys upgrade-insecure-requests even on HTTP loopback. Keep the
// compiled application's CSP intact and serve the test through real local TLS.
// The self-signed test certificate is ephemeral and never installed system-wide.
async function fixture(port){
 if(!['webkit','firefox'].includes(name))return {origin:'http://127.0.0.1:'+port,context:{},close:async()=>{}}
 const dir=mkdtempSync(join(tmpdir(),'nova-browser-cert-'))
 let server
 try{
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem')
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'ignore'})
  const publicPort=port+100
  server=createServer({key:readFileSync(key),cert:readFileSync(cert)},(req,res)=>{
   const upstream=request({hostname:'127.0.0.1',port,path:req.url,method:req.method,headers:{...req.headers,'x-forwarded-proto':'https','x-forwarded-host':'127.0.0.1:'+publicPort}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)})
   upstream.on('error',()=>{res.writeHead(502);res.end()});req.pipe(upstream)
  })
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(publicPort,'127.0.0.1',ok)})
  return {origin:'https://127.0.0.1:'+publicPort,context:{ignoreHTTPSErrors:true},close:async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true})}}
 }catch(e){server?.close();rmSync(dir,{recursive:true,force:true});throw e}
}
// Mock-network UI suites are not PWA tests. Isolate service-worker registration
// so browser engines cannot route the mocked API through a real worker.
async function isolateMockNetwork(context){
 await context.addInitScript(()=>{if('serviceWorker' in navigator){navigator.serviceWorker.register=()=>Promise.reject(new Error('Local mock-network fixture'))}})
}
module.exports={name,launch:()=>playwright[name].launch(browserOptions),fixture,isolateMockNetwork}
