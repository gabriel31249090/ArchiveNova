/** Real PostgreSQL in an isolated local fixture; never connects to hosted DB. */
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {pathToFileURL} from 'node:url'
const packagePath=process.env.NOVA_EMBEDDED_PG_ENTRY
const {default:EmbeddedPostgres}=await import(packagePath?pathToFileURL(packagePath).href:'embedded-postgres')
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'landing-art-pg-fixture-')),user:'postgres',password:randomUUID(),port:55568,persistent:false,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB']})
let c,checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const load=name=>readFileSync(new URL('../../docs/public-media-prototype/'+name,import.meta.url),'utf8')
const admin='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',normal='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',media='cccccccc-cccc-4ccc-accc-cccccccccccc',other='dddddddd-dddd-4ddd-addd-dddddddddddd'
const asset='UklGRgQAAABXRUJQ' // synthetic bounded bytes reference only; decoders tested separately
const notice={title:'Synthetic first notice',body:'Fictional notice',destination:'partners',enabled:true}
try{
 await pg.initialise();await pg.start();c=pg.getPgClient();await c.connect()
 await c.query(`
 create role anon;create role authenticated;create role service_role bypassrls;
 create schema nova_security;
 create table public.profiles(id uuid primary key,role text,status text);
 create table nova_security.partner_notice(singleton boolean primary key default true check(singleton),revision integer not null default 1 check(revision>=1),draft jsonb not null,published jsonb not null,updated_at timestamptz not null default now());
 alter table nova_security.partner_notice enable row level security;
 revoke all on nova_security.partner_notice from public,anon,authenticated,service_role;
 create function public.public_get_partner_notice() returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $$select case when published->'enabled'='true'::jsonb then published else null end from nova_security.partner_notice where singleton$$;
 revoke execute on function public.public_get_partner_notice() from public,anon,authenticated,service_role;
 grant execute on function public.public_get_partner_notice() to anon,authenticated;
 alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
 `)
 await c.query("insert into public.profiles values($1,'ADMIN','ACTIVE'),($2,'USER','ACTIVE')",[admin,normal])
 await c.query("insert into nova_security.partner_notice(singleton,draft,published) values(true,$1,$1)",[notice])
 const fingerprint=async()=>({fn:(await c.query("select pg_get_functiondef('public.public_get_partner_notice()'::regprocedure) def")).rows[0].def,table:(await c.query("select column_name,data_type from information_schema.columns where table_schema='nova_security' and table_name='partner_notice' order by ordinal_position")).rows,row:(await c.query('select * from nova_security.partner_notice')).rows[0]})
 const before=await fingerprint()
 await c.query(load('landing-art-forward.sql'))
 eq(await fingerprint(),before)
 for(const role of ['anon','authenticated','service_role']){
  const canRead=(await c.query("select has_function_privilege($1,'public.nova_landing_art_read(boolean)','execute') yes",[role])).rows[0].yes
  const canWrite=(await c.query("select has_function_privilege($1,'public.nova_landing_art_write(uuid,integer,uuid,uuid,text,text)','execute') yes",[role])).rows[0].yes
  eq(canRead,role==='service_role');eq(canWrite,role==='service_role')
  eq((await c.query("select has_table_privilege($1,'nova_security.landing_notice_art','select') yes",[role])).rows[0].yes,false)
 }
 await c.query('set role service_role')
 const write=async(actor,rev,previous,id,alt,image)=>(await c.query('select public.nova_landing_art_write($1,$2,$3,$4,$5,$6) ok',[actor,rev,previous,id,alt,image])).rows[0].ok
 const read=async(bytes=false)=>(await c.query('select public.nova_landing_art_read($1) result',[bytes])).rows[0].result
 eq((await read()).art,null)
 eq(await write(normal,1,null,media,'Synthetic art',asset),false)
 eq(await write(admin,2,null,media,'Synthetic art',asset),false)
 eq(await write(admin,1,null,media,'Synthetic art',asset),true)
 eq((await read()).art,{id:media,alt:'Synthetic art'})
 eq((await read(true)).art,{id:media,alt:'Synthetic art',image:asset})
 eq(await write(admin,1,null,other,'Stale update',asset),false)
 eq(await write(admin,1,media,other,'Oversize','a'.repeat(349529)),false)
 eq(await write(admin,1,media,other,'Replacement art',asset),true)
 eq((await read()).art.id,other)
 await c.query('reset role')
 await c.query("update nova_security.partner_notice set revision=2,published=jsonb_set(published,'{title}','\"Replacement\"') where singleton")
 await c.query('set role service_role');eq((await read()).art,null)
 await c.query('reset role')
 await c.query('update nova_security.partner_notice set revision=3,published=$1 where singleton',[notice])
 await c.query('set role service_role')
 eq((await read()).art,null);eq(await write(admin,3,null,media,'New art',asset),true)
 eq(await write(admin,3,media,null,null,null),true);eq((await read()).art,null)
 await c.query('reset role')
 const preRollback=await fingerprint()
 await c.query(load('landing-art-rollback.sql'))
 eq(await fingerprint(),preRollback)
 eq((await c.query("select to_regclass('nova_security.landing_notice_art') gone")).rows[0].gone,null)
 console.log('PASS',checks,'real local PostgreSQL schema, role, revision and rollback checks')
}finally{await c?.end();await pg.stop()}
