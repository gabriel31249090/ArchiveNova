/** Isolated synthetic database test; no hosted or production connection. */
import {readFileSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const {default:EmbeddedPostgres}=await import(process.env.NOVA_EMBEDDED_POSTGRES_MODULE||'embedded-postgres')
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'nova-external-notice-')),user:'postgres',password:randomUUID(),port:55480,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=']})
let c,checks=0
const eq=(a,b)=>{assert.deepEqual(a,b);checks++}
const deny=async(p,re)=>{await assert.rejects(p,re);checks++}
const admin=randomUUID(),user=randomUUID(),moderator=randomUUID(),suspended=randomUUID()
const url='https://www.gutenberg.org/ebooks/1342'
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
 await c.query("insert into public.profiles values($1,'ADMIN','ACTIVE'),($2,'USER','ACTIVE'),($3,'MODERATOR','ACTIVE'),($4,'ADMIN','SUSPENDED')",[admin,user,moderator,suspended])
 await c.query(readFileSync(new URL('../../supabase/migrations/20261225231500_nova_managed_partner_notice.sql',import.meta.url),'utf8'))
 const adminGet=async()=> (await c.query('select public.admin_get_partner_notice() as v')).rows[0].v
 const get=async()=> (await c.query('select public.public_get_partner_notice() as v')).rows[0].v
 const saveExternal=async(rev,link,title='QA resource',body='Neutral fictional message',enabled=true)=>(await c.query('select public.admin_save_external_partner_notice($1,$2,$3,$4,$5) as v',[rev,title,body,link,enabled])).rows[0].v
 const saveInternal=async(rev)=>(await c.query('select public.admin_save_partner_notice($1,$2,$3,$4,$5) as v',[rev,'QA internal','Neutral fictional message','faq',true])).rows[0].v
 const publish=async rev=>(await c.query('select public.admin_publish_partner_notice($1) as v',[rev])).rows[0].v
 const as=async(r,id='')=>{await c.query('reset role');await c.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await c.query('set role '+r)}
 const initialRow=(await c.query('select revision,draft,published from nova_security.partner_notice')).rows[0]
 await c.query(readFileSync(new URL('../../supabase/migrations/20261226000100_nova_partner_reviewed_external_drafts.sql',import.meta.url),'utf8'))
 eq((await c.query('select revision,draft,published from nova_security.partner_notice')).rows[0],initialRow)
 eq((await c.query('select count(*)::int as n from nova_security.partner_notice_external_reviews')).rows[0].n,0)
 await as('anon');eq(await get(),initialRow.published);await deny(saveExternal(1,url),/permission denied/)
 await deny(c.query('select * from nova_security.partner_notice_external_reviews'),/permission denied/)
 for(const id of [user,moderator,suspended]){await as('authenticated',id);await deny(saveExternal(1,url),/ADMIN_ONLY/);await deny(publish(1),/ADMIN_ONLY/)}
 await as('authenticated',admin)
 await deny(c.query("insert into nova_security.partner_notice_external_reviews(url,approved_notice,active) values($1,'{}',true)",[url]),/permission denied/)
 for(const link of ['http://www.gutenberg.org/ebooks/1342','https://www.gutenberg.org/ebooks/1342?utm=x','https://www.gutenberg.org/ebooks/1342#fragment','https://www.gutenberg.org@sample.invalid/ebooks/1342','https://www.gutenberg.org/ebooks/1342\n','https://rootapp.gg/invite','https://example.invalid','https://github.com/gabriel31249090/ArchiveNova/issues','https://openlibrary.org/works/OL82563W/','//www.gutenberg.org/ebooks/1342'])await deny(saveExternal(1,link),/INVALID_NOTICE/)
 await deny(saveExternal(1,url,'QA','Neutral text with www.example.invalid'),/INVALID_NOTICE/)
 eq((await adminGet()).revision,1)
 let saved=await saveExternal(1,url);eq(saved.revision,2);eq(saved.external_reviewed,false);eq(saved.published,initialRow.published);eq(await get(),initialRow.published)
 await deny(publish(2),/PARTNER_URL_REVIEW_REQUIRED/);eq((await adminGet()).revision,2)
 // Synthetic operator review, exact copy and URL, within the ephemeral database only.
 await c.query('reset role');await c.query('insert into nova_security.partner_notice_external_reviews(url,approved_notice,active) values($1,$2,true)',[url,JSON.stringify(saved.draft)])
 await as('authenticated',admin);eq((await adminGet()).external_reviewed,true)
 await deny(publish(1),/REVISION_CONFLICT/)
 let published=await publish(2);eq(published.revision,3);eq(published.published,saved.draft);eq(await get(),saved.draft)
 await as('anon');eq((await get()).external_url,url)
 await as('authenticated',admin);saved=await saveExternal(3,url,'Changed neutral title');eq(saved.external_reviewed,false);await deny(publish(4),/PARTNER_URL_REVIEW_REQUIRED/)
 eq((await get()).title,'QA resource')
 // Revoking review hides the external notice, without changing revision or draft.
 await c.query('reset role');await c.query('update nova_security.partner_notice_external_reviews set active=false where url=$1',[url])
 await as('anon');eq(await get(),null)
 await as('authenticated',admin);eq((await adminGet()).revision,4);saved=await saveExternal(4,url,'QA disabled','Neutral fictional message',false);published=await publish(5);eq(published.revision,6);eq(await get(),null)
 // Existing old internal save and publish RPC remains usable.
 saved=await saveInternal(6);eq(saved.draft.destination,'faq');eq(saved.draft.external_url,undefined);published=await publish(7);eq(published.revision,8);eq((await get()).destination,'faq')
 console.log('PASS',checks,'synthetic database URL review assertions')
}finally{await c?.end();await pg.stop().catch(()=>{})}
