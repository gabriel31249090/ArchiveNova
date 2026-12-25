import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync,mkdtempSync } from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'nova-partner-qa-')),user:'postgres',password:randomUUID(),port:55479,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=']})
let c,checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const deny=async(p,re)=>{await assert.rejects(p,re);checks++}
const A=randomUUID(),U=randomUUID(),M=randomUUID(),S=randomUUID()
try{
 await pg.initialise();await pg.start();c=pg.getPgClient();await c.connect()
 await c.query(`
 create role anon;create role authenticated;create role service_role;
 create schema auth;create schema nova_security;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.profiles(id uuid primary key,role text not null,status text not null);
 create table public.audit_log(actor_user_id uuid,action text,entity_type text,metadata jsonb);
 create function public.is_admin() returns boolean language sql stable security definer set search_path=public,pg_temp as $$select exists(select 1 from public.profiles where id=auth.uid() and role='ADMIN' and status='ACTIVE')$$;
 `)
 await c.query('insert into public.profiles values($1,\'ADMIN\',\'ACTIVE\'),($2,\'USER\',\'ACTIVE\'),($3,\'MODERATOR\',\'ACTIVE\'),($4,\'ADMIN\',\'SUSPENDED\')',[A,U,M,S])
 await c.query(readFileSync(new URL('../../supabase/migrations/20261225231500_nova_managed_partner_notice.sql',import.meta.url),'utf8'))
 const as=async (r,id='')=>{await c.query('reset role');await c.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await c.query('set role '+r)}
 const get=async()=> (await c.query('select public.public_get_partner_notice() as v')).rows[0].v
 const adminGet=async()=> (await c.query('select public.admin_get_partner_notice() as v')).rows[0].v
 const save=async(rev,title,body,dest,enabled)=> (await c.query('select public.admin_save_partner_notice($1,$2,$3,$4,$5) as v',[rev,title,body,dest,enabled])).rows[0].v
 const publish=async rev=> (await c.query('select public.admin_publish_partner_notice($1) as v',[rev])).rows[0].v
 await as('anon');let initial=await get();eq(initial.destination,'partners');eq(Object.keys(initial).sort().join(','),'body,destination,enabled,title')
 await deny(adminGet(),/permission denied/);await deny(c.query('select * from nova_security.partner_notice'),/permission denied/)
 for(const id of [U,M,S]){await as('authenticated',id);await deny(adminGet(),/ADMIN_ONLY/);await deny(save(1,'Test','Synthetic copy','partners',true),/ADMIN_ONLY/);await deny(publish(1),/ADMIN_ONLY/);eq((await get()).title,initial.title)}
 await as('authenticated',A);eq((await adminGet()).revision,1);eq((await adminGet()).draft.title,initial.title)
 await deny(save(1,'','QA','partners',true),/INVALID_NOTICE/)
 await deny(save(1,'Test','QA','external',true),/INVALID_NOTICE/)
 await deny(save(1,'Test','QA https://example.invalid','partners',true),/INVALID_NOTICE/)
 await deny(save(1,'Test','QA rootapp.gg/test','partners',true),/INVALID_NOTICE/)
 await deny(save(0,'Test','QA','faq',true),/REVISION_CONFLICT/)
 let saved=await save(1,'QA title','Synthetic notice content','faq',true)
 eq(saved.revision,2);eq(saved.draft.title,'QA title');eq(saved.published.title,initial.title);eq((await get()).title,initial.title)
 await deny(publish(1),/REVISION_CONFLICT/)
 let pub=await publish(2);eq(pub.revision,3);eq(pub.published.title,'QA title');eq((await get()).destination,'faq')
 await as('anon');eq((await get()).title,'QA title')
 await as('authenticated',A);saved=await save(3,'QA title','Synthetic notice content','faq',false);eq(saved.revision,4);eq((await get()).enabled,true);pub=await publish(4);eq(pub.revision,5);eq(await get(),null)
 await c.query('reset role');eq((await c.query("select count(*)::int as n from public.audit_log where actor_user_id=$1",[A])).rows[0].n,4)
 eq((await c.query("select has_table_privilege('authenticated','nova_security.partner_notice','SELECT') as p")).rows[0].p,false)
 eq((await c.query("select has_function_privilege('anon','public.admin_publish_partner_notice(integer)','EXECUTE') as p")).rows[0].p,false)
 console.log('PASS '+checks+' managed notice assertions; synthetic database only')
} finally {await c?.end();await pg.stop().catch(()=>{})}
