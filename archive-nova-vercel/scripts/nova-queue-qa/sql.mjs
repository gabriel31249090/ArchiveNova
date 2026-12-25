import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const db=new PGlite()
await db.waitReady
await db.exec("create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key, raw_app_meta_data jsonb, raw_user_meta_data jsonb);")
const dir=fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
for(const f of ['20261224024000_nova_queue_foundation.sql','20261224025000_nova_queue_signup_release.sql','20261224025001_nova_queue_reservation_safety.sql','20261224025216_nova_queue_signup_gate.sql']){
 await db.exec(readFileSync(dir+f,'utf8'))
}
let checks=0
function eq(actual, expected){assert.equal(actual,expected);checks++}
async function call(name, args){return (await db.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') as result',args)).rows[0].result}
const poll=id=>call('nova_queue_poll',[id])
const claim=(id,exec)=>call('nova_queue_claim_signup_v2',[id,exec])
const finish=(id,exec)=>call('nova_queue_finish_signup_v2',[id,exec])
const age=async id=>db.query("update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 seconds' where id=$1",[id])
const expire=async id=>db.query("update nova_queue.tickets set admitted_until=clock_timestamp()-interval '1 second' where id=$1",[id])
const a=randomUUID(),b=randomUUID(),c=randomUUID(),e=randomUUID(),f=randomUUID()
eq((await poll(a)).state,'disabled')
async function createAuth(id,app={},user={}){
 return db.query('insert into auth.users(id,raw_app_meta_data,raw_user_meta_data) values ($1,$2,$3) returning raw_app_meta_data',[id,JSON.stringify(app),JSON.stringify(user)])
}
const existing=randomUUID()
await createAuth(existing,{}, {})
eq((await db.query('select count(*)::int n from auth.users')).rows[0].n,1)
await db.exec('update nova_queue.settings set enabled=true,capacity=1')
eq((await poll(a)).state,'admitted')
eq((await poll(a)).state,'rate_limited')
eq((await poll(b)).state,'waiting')
eq((await poll(c)).position,2)
eq(await claim(a,e),true)
const victim=randomUUID()
async function denied(action){await assert.rejects(action,/Cadastro disponível/);checks++}
await denied(createAuth(victim,{},{}))
await denied(createAuth(victim,{}, {nova_queue_claim:{ticket_id:a,execution_id:e}}))
await denied(createAuth(victim,{nova_queue_claim:{ticket_id:a,execution_id:f}},{}))
await denied(createAuth(victim,{nova_queue_claim:{ticket_id:'invalid',execution_id:e}},{}))
const stored=(await createAuth(victim,{nova_queue_claim:{ticket_id:a,execution_id:e},nova_legal:{terms_version:'qa'}},{})).rows[0].raw_app_meta_data
eq('nova_queue_claim' in stored,false)
eq(stored.nova_legal.terms_version,'qa')
await denied(createAuth(randomUUID(),{nova_queue_claim:{ticket_id:a,execution_id:e}},{}))
eq((await db.query('select count(*)::int n from auth.users where id=$1',[existing])).rows[0].n,1)
eq(await claim(a,f),false)
await expire(a)
eq((await poll(a)).state,'processing')
await age(b)
eq((await poll(b)).state,'waiting')
eq(await finish(a,f),false)
eq(await finish(a,e),true)
eq(await finish(a,e),false)
eq((await poll(a)).state,'finished')
await age(c)
eq((await poll(c)).state,'waiting')
await age(b)
eq((await poll(b)).state,'admitted')
eq(await claim(a,f),false)
await expire(b)
await age(c)
eq((await poll(c)).state,'admitted')
eq(await claim(b,f),false)
for(let i=0;i<180;i++) eq(await call('nova_queue_allow_identity',['a'.repeat(64)]),true)
eq(await call('nova_queue_allow_identity',['a'.repeat(64)]),false)
eq(await call('nova_queue_allow_identity',['b'.repeat(64)]),true)
eq(await call('nova_queue_allow_identity',['invalid']),false)
for(const role of ['anon','authenticated']){
 const q=await db.query("select has_function_privilege($1,'public.nova_queue_poll(uuid)','EXECUTE') as p,has_function_privilege($1,'public.nova_queue_claim_signup_v2(uuid,uuid)','EXECUTE') as c,has_function_privilege($1,'public.nova_queue_finish_signup_v2(uuid,uuid)','EXECUTE') as f",[role])
 for(const v of Object.values(q.rows[0]))eq(v,false)
}
eq((await db.query("select has_function_privilege('service_role','public.nova_queue_claim_signup(uuid)','EXECUTE') as p")).rows[0].p,false)
console.log('isolated PostgreSQL (PGlite) assertions:',checks)
await db.close()
