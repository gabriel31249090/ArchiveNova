import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createClientDiagnostics} from '../../lib/client-diagnostic.ts'
import {publicSignupError,publicLoginError} from '../../lib/auth-public-error.ts'
import {publicWorkError} from '../../lib/public-work-error.ts'
import {QueueWaitError,publicQueueWaitError} from '../../lib/nova-queue/public-error.ts'
import {publicImportMessage} from '../../lib/public-import-error.ts'
import {IMPORT_FILE_LIMIT_MESSAGE} from '../../lib/import-limits.ts'
let checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const marker='QA_FICTIONAL_PROVIDER_DETAIL'
let now=0,lines=[]
const log=createClientDiagnostics(line=>lines.push(line),()=>now)
log('work-update');log('work-update');log('writer-sync');log(marker);log({toString(){throw Error(marker)}})
eq(lines,['[Archive Nova] UI operation failed: work-update','[Archive Nova] UI operation failed: writer-sync'])
now=59999;log('work-update');eq(lines.length,2)
now=60000;log('work-update');eq(lines.length,3)
now=NaN;log('reader-load');eq(lines.length,3)
now=1;log('reader-load');eq(lines.length,4)
eq(lines.some(x=>x.includes(marker)),false)
assert.doesNotThrow(()=>createClientDiagnostics(()=>{throw Error(marker)})('admin-load'));checks++
const unexpected={message:marker,details:marker,hint:marker,code:'unexpected_provider_error',status:400}
const common=publicSignupError(unexpected)
for(const code of ['user_already_exists','email_exists','signup_disabled','unexpected_provider_error','user_not_found','invalid_credentials'])eq(publicSignupError({...unexpected,code}),common)
eq(publicSignupError(undefined),common)
eq(publicSignupError({...unexpected,status:429}),'Muitas tentativas de cadastro. Aguarde um pouco e tente novamente.')
eq(publicSignupError({...unexpected,code:'over_email_send_rate_limit'}),publicSignupError({...unexpected,status:429}))
eq(publicSignupError({...unexpected,code:'weak_password'}),'Escolha uma senha mais forte e tente novamente.')
eq(publicSignupError({...unexpected,code:'email_address_invalid'}),'Confira o formato do endereço de e-mail e tente novamente.')
eq(publicSignupError({...unexpected,status:503}),'O cadastro está temporariamente indisponível. Tente novamente mais tarde.')
eq(publicLoginError(unexpected).includes(marker),false)
for(const op of ['work_update','chapter_update','chapter_delete','chapter_reorder','chapter_add','work_delete']){
 const generic=publicWorkError(unexpected,op)
 eq(generic.includes(marker),false);eq(publicWorkError({message:'__proto__'},op),generic);eq(publicWorkError({message:'constructor'},op),generic);eq(publicWorkError({message:'INVALID_TITLE '+marker},op),generic)
}
eq(publicWorkError({message:'INVALID_TITLE',details:marker},'work_update'),'Informe um título de 1 a 300 caracteres.')
eq(publicWorkError({message:'FANDOM_REQUIRED'},'work_update'),'Adicione pelo menos um fandom à obra.')
eq(publicWorkError({message:'EMPTY_CHAPTER'},'chapter_add'),'Escreva o conteúdo do capítulo antes de salvar.')
eq(publicWorkError({message:'NOT_OWNER'},'chapter_update'),publicWorkError({message:'CHAPTER_NOT_FOUND'},'chapter_update'))
eq(publicWorkError({message:'INVALID_CHAPTER_ORDER'},'chapter_reorder'),publicWorkError({message:'FOREIGN_CHAPTER_IN_ORDER'},'chapter_reorder'))
eq(publicWorkError(null,'__proto__'),'Não foi possível concluir a alteração. Tente novamente.')
const processing=publicQueueWaitError(new QueueWaitError('processing'))
eq(processing,'Um cadastro anterior ainda está sendo processado. Aguarde e tente entrar.')
const offline=publicQueueWaitError(new SyntaxError(marker))
eq(offline,'O cadastro está temporariamente indisponível. Você pode continuar navegando.')
eq(publicQueueWaitError(new QueueWaitError('unavailable')),offline)
eq(publicQueueWaitError(null),offline)
eq(publicQueueWaitError(new Error(marker)),offline)
const importGeneric=publicImportMessage(marker)
eq(importGeneric,'Não foi possível importar esse arquivo. Tente novamente.')
eq(publicImportMessage(new SyntaxError(marker)),importGeneric)
eq(publicImportMessage({message:marker}),importGeneric)
eq(publicImportMessage(IMPORT_FILE_LIMIT_MESSAGE),IMPORT_FILE_LIMIT_MESSAGE)
eq(publicImportMessage(new Error('Sua conta mudou. Importe novamente.'),true),'Sua conta mudou. Importe novamente.')
eq(publicImportMessage(new Error(marker),true),'Falha ao aplicar importação. Confira o texto atual antes de tentar novamente.')
eq(publicImportMessage(IMPORT_FILE_LIMIT_MESSAGE+' '+marker),importGeneric)
// Narrow regression guard for application-owned console calls in TS/TSX. It does
// not audit third-party library/browser/framework diagnostics or other channels.
const root=fileURLToPath(new URL('../../',import.meta.url));const dynamic=new Map([
  ['lib/client-diagnostic.ts','console.warn(message)'],['lib/nova-queue/security-events.ts','console.warn(line)'],
])
let calls=0
function walk(dir){for(const f of readdirSync(join(root,dir),{withFileTypes:true})){const rel=dir+'/'+f.name;if(f.isDirectory())walk(rel);else if(/\.tsx?$/.test(rel)){
 const text=readFileSync(join(root,rel),'utf8');for(const match of text.matchAll(/console\.(?:log|warn|error|info|debug)\([^\n]*/g)){
  const start=match[0];assert(/^console\.(?:log|warn|error|info|debug)\('[^'\n]*'\)/.test(start)||dynamic.has(rel)&&start.startsWith(dynamic.get(rel)),`Nonliteral app console call in ${rel}`);calls++;checks++
 }
}}}
for(const d of ['app','components','lib'])walk(d)
console.log('UI diagnostic and public-message assertions:',checks,'; app console sites:',calls)
