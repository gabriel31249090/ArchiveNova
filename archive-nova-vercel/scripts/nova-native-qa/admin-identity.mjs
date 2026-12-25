import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync,mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const dir=fileURLToPath(new URL('../../supabase/migrations/', import.meta.url))
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'nova-admin-qa-')),user:'postgres',password:randomUUID(),port:55435,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB']})
let c,checks=0
const eq=(a,b)=>{assert.equal(a,b);checks++}
const deny=async(p,re)=>{await assert.rejects(p,re);checks++}
try{
 await pg.initialise();await pg.start()
 c=pg.getPgClient();await c.connect()
 await c.query(`
 create role anon;create role authenticated;create role service_role;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
 create table public.profiles(id uuid primary key references auth.users(id),username text unique,display_name text,role text not null default 'USER',status text not null default 'ACTIVE',updated_at timestamptz default now());
 create table public.user_preferences(user_id uuid primary key);
 create table public.pseuds(user_id uuid,name text,is_default boolean);
 create table public.audit_log(actor_user_id uuid,action text,entity_type text,entity_id uuid,metadata jsonb);
 create function public.is_admin() returns boolean language sql stable security definer set search_path=public,pg_temp as $$select exists(select 1 from public.profiles where id=auth.uid() and role='ADMIN' and status='ACTIVE')$$;
 `)
 const old=readFileSync(dir+'202609140005_library_studio_reader.sql','utf8')
 const bootstrap=old.slice(old.indexOf('create or replace function public.protect_archive_admin_profile()'),old.indexOf('update public.profiles p\nset role'))
 // Replace the old owner address for the synthetic fixture so no real address is used.
 await c.query(bootstrap.replaceAll('gabriel31249090@gmail.com','qa-owner@example.invalid'))
 const rpc=readFileSync(dir+'202609140006_admin_security_center.sql','utf8')
 await c.query(rpc.slice(rpc.indexOf('create or replace function public.admin_set_user_role('),rpc.indexOf('-- -----------------------------------------------------------------------------\n-- 6. Content administration')).replaceAll('gabriel31249090@gmail.com','qa-owner@example.invalid'))
 await c.query(readFileSync(dir+'20261224023000_signup_role_hardening.sql','utf8'))
 await c.query('create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user()')
 const owner=randomUUID(),attacker=randomUUID(),other=randomUUID()
 const create=(id,email,metadata={})=>c.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',[id,email,JSON.stringify(metadata)])
 const role=async id=>(await c.query('select role from public.profiles where id=$1',[id])).rows[0].role
 // Existing legacy owner is ADMIN, then migration must preserve the role.
 await create(owner,'qa-owner@example.invalid')
 eq(await role(owner),'ADMIN')
 await c.query(readFileSync(dir+'20261224032500_nova_admin_identity_hardening.sql','utf8'))
 eq(await role(owner),'ADMIN')
 eq((await c.query('select profile_id from nova_security.protected_admins')).rows[0].profile_id,owner)
 // Even a synthetic signup using the formerly privileged address remains USER.
 await create(attacker,'qa-owner@example.invalid',{role:'ADMIN',username:'qa_attacker'})
 eq(await role(attacker),'USER')
 await c.query("update auth.users set email='changed@example.invalid' where id=$1",[owner])
 await deny(c.query("update public.profiles set role='USER' where id=$1",[owner]),/OWNER_ADMIN_PROTECTED/)
 await deny(c.query("update public.profiles set status='SUSPENDED' where id=$1",[owner]),/OWNER_ADMIN_PROTECTED/)
 await c.query("select set_config('request.jwt.claim.sub',$1,false)",[attacker])
 await deny(c.query("select public.admin_set_user_role($1,'ADMIN')",[attacker]),/ADMIN_ONLY/)
 await create(other,'other@example.invalid')
 await c.query("select set_config('request.jwt.claim.sub',$1,false)",[owner])
 await c.query("select public.admin_set_user_role($1,'MODERATOR')",[other])
 eq(await role(other),'MODERATOR')
 // Former address has no owner immunity; actual owner UUID retains protection.
 await c.query("select public.admin_set_user_status($1,'SUSPENDED','QA')",[attacker])
 eq((await c.query('select status from public.profiles where id=$1',[attacker])).rows[0].status,'SUSPENDED')
 eq((await c.query("select has_table_privilege('authenticated','nova_security.protected_admins','SELECT') x")).rows[0].x,false)
 eq(await role(owner),'ADMIN')
 console.log('Admin immutable identity assertions:',checks)
}finally{await c?.end();await pg.stop().catch(()=>{})}
