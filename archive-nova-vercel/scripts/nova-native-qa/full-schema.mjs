import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync, readdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const migrations=fileURLToPath(new URL('../../supabase/migrations/',import.meta.url))
const pg=new EmbeddedPostgres({databaseDir:mkdtempSync(join(tmpdir(),'nova-full-schema-')),user:'postgres',password:randomUUID(),port:55436,persistent:false,autoRehydrateSymlinks:true,postgresFlags:['-h','127.0.0.1','-c','unix_socket_directories=','-c','shared_buffers=32MB']})
let c, passed=0, active=''
try {
 await pg.initialise(); await pg.start(); c=pg.getPgClient(); await c.connect()
 // Minimal platform fixtures. This does not simulate GoTrue, REST, object storage or the cron scheduler.
 await c.query(`
 create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create schema storage; create schema extensions; create schema cron;
 -- Mimic Supabase hosted function default privileges, observed via QA advisors.
 alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
 alter default privileges in schema public grant select,insert,update,delete on tables to anon, authenticated, service_role;
 alter default privileges in schema public grant usage,select on sequences to anon, authenticated, service_role;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}');
 grant usage on schema auth to anon,authenticated,service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text not null);
 alter table storage.objects enable row level security;
 grant usage on schema storage to anon,authenticated,service_role;
 grant select on storage.objects to anon;
 grant select,insert,update,delete on storage.objects to authenticated;
 create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:greatest(cardinality(string_to_array(name,'/'))-1,0)]$$;
 create table cron.job(jobid bigint generated always as identity primary key,jobname text unique,schedule text,command text);
 create function cron.schedule(jobname text,schedule text,command text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command) values(jobname,schedule,command) on conflict (jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid$$;
 `)
 const files=readdirSync(migrations).filter(x=>x.endsWith('.sql')).sort()
 const sqlFor=(f, batch=false)=>{
   let sql=readFileSync(join(migrations,f),'utf8')
   // pg_cron isn't installed in embedded PG. Replace only its installation statement, retaining the SQL schedule stub.
   if(f==='202609150011_novashield_background_queue.sql') sql=sql.replace('create extension if not exists pg_cron with schema pg_catalog;','-- cron API fixture')
   // Historical migration has its own transaction; remove only known outer delimiters in batch mode.
   if(batch && f==='202609140006_admin_security_center.sql') sql=sql.replace(/^begin;$/m,'').replace(/^commit;$/m,'')
   return sql
 }
 const grouped=process.argv.includes('--batch')
 for (const f of grouped ? files.slice(0,4) : files) {
   active=f
   if(f==='20261225051900_nova_pseud_visibility.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-pseud-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy pseudonym exposures reproduced locally: 2; rolled back')
   }
   if(f==='20261224060100_nova_poll_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-poll-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy poll defects reproduced locally: 2; rolled back')
   }
   if(f==='20261224073100_nova_draft_review_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-draft-review-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy draft review defects reproduced locally: 3; rolled back')
   }
   if(f==='20261224073500_nova_list_membership_visibility.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-list-visibility-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy list membership exposure reproduced locally: 3; rolled back')
   }
   if(f==='20261224073700_nova_contribution_visibility.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-contribution-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy collaboration access defects reproduced locally: 3; rolled back')
   }
   if(f==='20261224133000_nova_comment_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-comment-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy comment defects reproduced locally: 3; rolled back')
   }
   if(f==='20261224143000_nova_hit_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-hits-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy analytics defects reproduced locally: 3; rolled back')
   }
   if(f==='20261224150000_nova_social_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-social-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy social defects reproduced locally: 2; rolled back')
   }
   if(f==='20261224150500_nova_chapter_notification_privacy.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-chapter-notices-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy chapter notice privacy defect reproduced locally; rolled back')
   }
   if(f==='20261224153000_nova_library_progress_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-library-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy library privacy and completion defects reproduced locally; rolled back')
   }
   if(f==='20261224163000_nova_sponsored_metrics_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-ads-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy sponsored metric defects reproduced locally; rolled back')
   }
   if(f==='20261224163500_nova_ad_request_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-ad-requests-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy ad request defect reproduced locally; rolled back')
   }
   if(f==='20261224170000_nova_support_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-support-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy support false duplicate rejection reproduced locally; rolled back')
   }
   if(f==='20261224173000_nova_work_engagement_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-work-engagement-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy work counter/notification defects reproduced locally; rolled back')
   }
   if(f==='20261224180000_nova_community_post_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-community-post-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy community post defects reproduced locally; rolled back')
   }
   if(f==='20261224183000_nova_writer_publish_integrity.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-writer-publish-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy writer missing revision and first schedule defects reproduced locally; rolled back')
   }
   if(f==='20261224184500_nova_writer_literal_search.sql'){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-writer-tools-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy writer wildcard false match reproduced locally; rolled back')
   }
   if(f.endsWith('_nova_profile_legacy_visibility.sql')){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-profile-legacy-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy profile disclosure reproduced: 5 isolated assertions; rolled back')
   }
   if(f.endsWith('_nova_list_owner_privacy.sql')){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-list-owner-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy public-list owner metadata and hidden counts reproduced locally; rolled back')
   }
   if(f.endsWith('_nova_profile_calendar_support_privacy.sql')){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-profile-calendar-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy calendar/support: four privacy defects reproduced locally; rolled back')
   }
   if(f.endsWith('_nova_taxonomy_discovery_privacy.sql')){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-taxonomy-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy taxonomy: count/association/suggestion/sidebar defects despite already filtered work cards reproduced locally')
   }
   if(f.endsWith('_nova_recommendation_resume_privacy.sql')){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-recommendation-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy recommendations inferred unavailable tags and home referenced withdrawn chapters and hidden count')
   }
   if(f.endsWith('_nova_social_notification_privacy.sql')){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-social-notifications-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy social notification count, blocked/inactive actor, hidden reply/comment metadata reproduced')
   }
   if(f.endsWith('_nova_collaboration_invite_integrity.sql')){
     await c.query(readFileSync(fileURLToPath(new URL('./local-qa-collaboration-invite-before.sql',import.meta.url)),'utf8'))
     console.log('Legacy blocked/duplicate invites, direct acceptance, declined replay and private title disclosed')
   }
   await c.query(sqlFor(f)); passed++; console.log('PASS',f)
 }
 if(grouped){
   const remaining=files.slice(4)
   active='remaining '+remaining.length+' migrations in one transaction'
   await c.query('begin;\n'+remaining.map(f=>'-- '+f+'\n'+sqlFor(f,true)).join('\n')+
     "\ndelete from cron.job where jobname in ('archive_nova_publish_scheduled','archivenova-novashield-pending');\ncommit;")
   passed+=remaining.length
   console.log('PASS batch',remaining.length)
 }
 const {rows:[counts]}=await c.query(`select
 (select count(*)::int from pg_tables where schemaname='public') tables,
 (select count(*)::int from pg_policies where schemaname='public') policies,
 (select count(*)::int from pg_tables where schemaname='public' and not rowsecurity) unprotected_tables`)
 console.log(JSON.stringify({passed,...counts,fixture:'native Postgres; auth/storage/cron platform stubs'}))
 assert.equal(passed,files.length)
 assert.equal(counts.unprotected_tables,0)
 assert.ok(counts.tables>=60)
 assert.ok(counts.policies>=150)
 const signatures=readFileSync(join(migrations,'20261224033600_nova_rpc_anon_hardening.sql'),'utf8').matchAll(/^revoke execute on function (.+?) from public, anon;$/gm)
 let rpcChecks=0
 for(const [,signature] of signatures){
   const {rows:[perm]}=await c.query("select has_function_privilege('anon',$1,'EXECUTE') anon,has_function_privilege('authenticated',$1,'EXECUTE') authenticated",[signature.replace(/\b[a-z_][a-z_0-9]* (?=(?:uuid|text|integer|boolean|jsonb|bigint|timestamp with time zone)\b)/g,'')])
   assert.equal(perm.anon,false,signature); assert.equal(perm.authenticated,true,signature); rpcChecks+=2
 }
 for(const sig of ['public.get_public_profile(text)','public.is_username_available(text)','public.get_reader_preferences()','public.discovery_feed(text,integer,integer)']){
   const {rows:[p]}=await c.query("select has_function_privilege('anon',$1,'EXECUTE') ok",[sig]);assert.equal(p.ok,true,sig);rpcChecks++
 }
 console.log('RPC permission assertions:',rpcChecks)
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-transaction.sql',import.meta.url)),'utf8'))
 console.log('QA transaction assertions: 16; all synthetic changes rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-recovery-rate.sql',import.meta.url)),'utf8'))
 console.log('QA rate/recovery transaction assertions: 8; all synthetic changes rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-age-reader.sql',import.meta.url)),'utf8'))
 console.log('QA age/reader transaction assertions: 5; all synthetic changes rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-legal.sql',import.meta.url)),'utf8'))
 console.log('QA legal transaction assertions: 16; all synthetic changes rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-account-request.sql',import.meta.url)),'utf8'))
 console.log('QA deletion-request transaction assertions: 19; all synthetic changes rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-private-media.sql',import.meta.url)),'utf8'))
 console.log('QA private media predicate assertions: 11; all synthetic changes rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-notification-preferences.sql',import.meta.url)),'utf8'))
 console.log('QA notification preferences assertions: 6; all synthetic changes rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-storage-policies.sql',import.meta.url)),'utf8'))
 console.log('Local storage fixture RLS assertions: 11; all synthetic changes rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-anon-table-grants.sql',import.meta.url)),'utf8'))
 console.log('QA anonymous grants checks: 62; no database data modified')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-auth-table-grants.sql',import.meta.url)),'utf8'))
 console.log('QA authenticated grants checks: 33; no database data modified')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-queue-resume.sql',import.meta.url)),'utf8'))
 console.log('QA queue resume assertions: 11; all synthetic changes rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-admin-queue-controls.sql',import.meta.url)),'utf8'))
 console.log('QA queue admin and pause assertions: 20; all synthetic changes rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-adaptive-queue.sql',import.meta.url)),'utf8'))
 console.log('QA adaptive capacity assertions: 14; all synthetic changes rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-poll-integrity.sql',import.meta.url)),'utf8'))
 console.log('QA poll integrity assertions: 22; synthetic data rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-draft-review-integrity.sql',import.meta.url)),'utf8'))
 console.log('QA draft-review integration: 21 assertions; synthetic data rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-list-membership.sql',import.meta.url)),'utf8'))
 console.log('QA list membership assertions: 20; synthetic data rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-contribution-visibility.sql',import.meta.url)),'utf8'))
 console.log('QA contribution visibility assertions: 13; synthetic data rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-report-integrity.sql',import.meta.url)),'utf8'))
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-comment-integrity.sql',import.meta.url)),'utf8'))
 console.log('Comment integrity fixture: successful rollback')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-hit-integrity.sql',import.meta.url)),'utf8'))
 console.log('Hit integrity fixture: successful rollback')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-social-integrity.sql',import.meta.url)),'utf8'))
 console.log('Social integrity fixture: successful rollback')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-chapter-notices.sql',import.meta.url)),'utf8'))
 console.log('Chapter notification privacy fixture: successful rollback')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-library-progress.sql',import.meta.url)),'utf8'))
 console.log('Library progress fixture: successful rollback')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-sponsored-metrics.sql',import.meta.url)),'utf8'))
 console.log('Sponsored metric fixture: successful rollback')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-ad-requests.sql',import.meta.url)),'utf8'))
 console.log('Ad request fixture: successful rollback')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-support.sql',import.meta.url)),'utf8'))
 console.log('Support integrity fixture: successful rollback')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-work-engagement.sql',import.meta.url)),'utf8'))
 console.log('Work engagement fixture: successful rollback')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-community-post.sql',import.meta.url)),'utf8'))
 console.log('Community post integrity fixture: successful rollback')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-writer-publish.sql',import.meta.url)),'utf8'))
 console.log('Writer publish integrity fixture: successful rollback')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-writer-tools.sql',import.meta.url)),'utf8'))
 console.log('Writer tools fixture: import, reorder, literal search/replace, snapshot restore, delete and owner protection passed')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-writer-images.sql',import.meta.url)),'utf8'))
 console.log('Writer image RLS: draft/beta/revocation/publication/private/unpublished/foreign reference/quota fixtures passed')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-writer-visible-search.sql',import.meta.url)),'utf8'))
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-work-covers.sql',import.meta.url)),'utf8'))
 console.log('Work cover authorization/bucket/replace/privacy/rate checks passed locally')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-work-cover-lifecycle.sql',import.meta.url)),'utf8'))
 console.log('Work cover lifecycle: stage, privacy, retirement, leases, quota, cascade and late-bind fixture passed')
 await c.query(readFileSync(fileURLToPath(new URL('./hosted-qa-profile-media.sql',import.meta.url)),'utf8'))
 console.log('Profile media RLS/ownership/blocks/moderation/rate fixture passed locally')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-profile-media-reports.sql',import.meta.url)),'utf8'))
 console.log('QA version-bound profile media reports: synthetic transaction rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-profile-media-retired.sql',import.meta.url)),'utf8'))
 console.log('QA retired profile media lifecycle: 30 transactional assertions; synthetic transaction rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-profile-legacy-visibility.sql',import.meta.url)),'utf8'))
 console.log('QA profile legacy visibility and settings: 65 assertions; isolated synthetic transaction rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-profile-media-stage.sql',import.meta.url)),'utf8'))
 console.log('QA staged profile media: 25 transactional assertions; isolated synthetic transaction rolled back')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-media-discovery.sql',import.meta.url)),'utf8'))
 console.log('QA media owner discovery: 15 privilege, freshness, cap, cascade and fairness checks passed')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-shelf-order.sql',import.meta.url)),'utf8'))
 console.log('QA shelf order: privacy/ownership/visibility/limits/conflict fixture passed')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-list-owner-privacy.sql',import.meta.url)),'utf8'))
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-pseud-visibility.sql',import.meta.url)),'utf8'))
 console.log('QA pseudonym visibility: 10 local assertions, no real identities')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-appearance-copy.sql',import.meta.url)),'utf8'))
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-profile-calendar-privacy.sql',import.meta.url)),'utf8'))
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-block-management.sql',import.meta.url)),'utf8'))
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-taxonomy-privacy.sql',import.meta.url)),'utf8'))
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-recommendation-privacy.sql',import.meta.url)),'utf8'))
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-reader-related.sql',import.meta.url)),'utf8'))
 console.log('Reader related public works: bounded query and exclusions for guest, reader, owner and block passed (7 assertions)')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-social-notifications-privacy.sql',import.meta.url)),'utf8'))
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-collaboration-invite-privacy.sql',import.meta.url)),'utf8'))
 console.log('Collaboration invitations: blocks, idempotence, consent, direct grants, declined metadata, alert visibility and quotas passed')
 console.log('Social notification privacy: guest/owner, both block directions, inactive actors, hidden works/comments, read counts and history restoration passed')
 console.log('Recommendation/resume: private interests, withdrawn chapters, saved data retention, restored access, all feed modes and guest passed')
 await c.query(readFileSync(fileURLToPath(new URL('./local-qa-extra-palettes.sql',import.meta.url)),'utf8'))
 console.log('New palette copy allowlist: four built-ins saved, extra local color and arbitrary palette rejected')
 console.log('Taxonomy visibility: guest, blocked, inactive, adult guard, related, suggestions, stats and sitemap passed')
 console.log('Block management: private owner list, inactive targets, pagination, idempotent state, reverse isolation passed')
 console.log('Calendar/support privacy: public, follower, owner, hidden publication, blocks and suspended account fixtures passed')
 console.log('Appearance copy: owner checks, validation, revision tombstones, rate limit and cascade passed')
 console.log('QA list owner privacy: blocked/inactive lists, visible counts, owner access passed')
 console.log('Writer visible search fixture: text-only, entities, markup, image, snapshots, ownership and bounds passed')
 const publishActor=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-publish-race@example.invalid')",[publishActor])
 const writerClients=Array.from({length:4},()=>pg.getPgClient())
 try{
   await Promise.all(writerClients.map(async client=>{await client.connect();await client.query("select set_config('request.jwt.claim.sub',$1,false)",[publishActor]);await client.query('set role authenticated')}))
   const draft=(await writerClients[0].query("select public.create_writer_draft('QA publish race','First','<p>Fictional concurrent manuscript</p>','{}'::jsonb,3) data")).rows[0].data
   const publishes=await Promise.all(writerClients.map(client=>client.query("select public.publish_writer_draft_checked($1,1,'QA concurrent publication','','GENERAL','ONGOING',array['QA Fandom'],array[]::text[],null,'pt-BR',true) id",[draft.id])))
   assert.equal(new Set(publishes.map(x=>x.rows[0].id)).size,1)
   assert.equal(Number((await c.query('select count(*) from public.works where creator_id=$1',[publishActor])).rows[0].count),1)
   assert.equal(Number((await c.query('select count(*) from nova_security.writer_publication_receipts where owner_id=$1',[publishActor])).rows[0].count),1)
   assert.equal(Number((await c.query('select count(*) from public.drafts where user_id=$1',[publishActor])).rows[0].count),0)
   const another=(await writerClients[0].query("select public.create_writer_draft('QA save race','First','<p>Fictional draft</p>','{}'::jsonb,2) data")).rows[0].data
   const chapter=(await c.query('select id from public.draft_chapters where draft_id=$1',[another.id])).rows[0].id
   await writerClients[0].query('begin')
   const saved=(await writerClients[0].query("select public.save_writer_draft($1,$2,'QA save race','First','<p>New fictional revision</p>','{}'::jsonb,3,1,1) data",[another.id,chapter])).rows[0].data
   assert.equal(saved.ok,true)
   const stale=writerClients[1].query("select public.publish_writer_draft_checked($1,1,'QA stale publication','','GENERAL','ONGOING',array['QA Fandom'],array[]::text[],null,'pt-BR',true) id",[another.id]).then(()=>null,e=>e)
   await new Promise(r=>setTimeout(r,75));await writerClients[0].query('commit')
   assert.equal((await stale)?.message,'DRAFT_CHANGED')
   assert.equal((await c.query('select content_html from public.draft_chapters where id=$1',[chapter])).rows[0].content_html,'<p>New fictional revision</p>')
   console.log('Writer concurrency: four same-draft publish calls produce one work; stale publish waits for save then fails without deleting updated manuscript')
 }finally{
   await Promise.all(writerClients.map(client=>client.end()))
   await c.query('delete from public.works where creator_id=$1',[publishActor]);await c.query('delete from auth.users where id=$1',[publishActor])
 }

 const postActor=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-post-race@example.invalid')",[postActor])
 const postClients=Array.from({length:4},()=>pg.getPgClient())
 try{
   await Promise.all(postClients.map(async client=>{await client.connect();await client.query("select set_config('request.jwt.claim.sub',$1,false)",[postActor]);await client.query('set role authenticated')}))
   const creates=await Promise.all(postClients.map(client=>client.query("select public.create_community_post('QA simultaneous post',array[]::text[],'PUBLIC','QA poll?',array['One','Two']) id")))
   const id=creates[0].rows[0].id
   assert.equal(new Set(creates.map(x=>x.rows[0].id)).size,1)
   assert.equal(Number((await c.query('select count(*) from public.community_posts where author_id=$1',[postActor])).rows[0].count),1)
   assert.equal(Number((await c.query("select count(*) from public.rate_limit_events where actor_id=$1 and bucket='COMMUNITY_POST'",[postActor])).rows[0].count),1)
   assert.equal(Number((await c.query('select count(*) from public.post_poll_options where post_id=$1',[id])).rows[0].count),2)
   const toggles=await Promise.all(postClients.map(client=>client.query('select public.toggle_post_like($1) liked',[id])))
   assert.equal(toggles.filter(x=>x.rows[0].liked===true).length,2)
   assert.equal(Number((await c.query('select likes_count from public.community_posts where id=$1',[id])).rows[0].likes_count),0)
   console.log('Community concurrency: four identical posts one row/quota, poll options intact; four toggles balanced')
 }finally{await Promise.all(postClients.map(client=>client.end()));await c.query('delete from public.community_posts where author_id=$1',[postActor]);await c.query('delete from auth.users where id=$1',[postActor])}

 const engagementAuthor=randomUUID(),engagementReader=randomUUID(),engagementWork=randomUUID(),engagementChapter=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-counter-author@example.invalid'),($2,'qa-counter-reader@example.invalid')",[engagementAuthor,engagementReader])
 await c.query("insert into public.works(id,creator_id,title,rating,status,visibility) values($1,$2,'Concurrent QA work','GENERAL','ONGOING','PUBLIC')",[engagementWork,engagementAuthor])
 await c.query("insert into public.chapters(id,work_id,chapter_number,content,status) values($1,$2,1,'Fictional QA text','PUBLISHED')",[engagementChapter,engagementWork])
 const engagementClients=Array.from({length:4},()=>pg.getPgClient()),commentActors=[engagementReader,randomUUID(),randomUUID(),randomUUID()]
 for(const [i,id] of commentActors.slice(1).entries())await c.query('insert into auth.users(id,email) values($1,$2)',[id,'qa-counter-extra-'+i+'@example.invalid'])
 try{
   await Promise.all(engagementClients.map(async client=>{await client.connect();await client.query("select set_config('request.jwt.claim.sub',$1,false)",[engagementReader]);await client.query('set role authenticated')}))
   const toggles=await Promise.all(engagementClients.map(client=>client.query('select public.toggle_kudos($1) ok',[engagementWork])))
   assert.equal(toggles.filter(r=>r.rows[0].ok===true).length,2)
   assert.equal(Number((await c.query('select kudos_count from public.works where id=$1',[engagementWork])).rows[0].kudos_count),0)
   assert.equal(Number((await c.query("select count(*) from public.notifications where type='KUDOS' and work_id=$1",[engagementWork])).rows[0].count),1)
   await Promise.all(engagementClients.map((client,i)=>client.query("select set_config('request.jwt.claim.sub',$1,false)",[commentActors[i]])))
   await Promise.all(engagementClients.map((client,i)=>client.query("insert into public.comments(chapter_id,user_id,body) values($1,$2,$3)",[engagementChapter,commentActors[i],'QA parallel reader remark '+i])))
   assert.equal(Number((await c.query('select comments_count from public.works where id=$1',[engagementWork])).rows[0].comments_count),4)
   await c.query('delete from public.chapters where id=$1',[engagementChapter])
   const {rows:[finalCounts]}=await c.query('select comments_count,chapter_count,word_count from public.works where id=$1',[engagementWork])
   assert.equal(Number(finalCounts.comments_count),0);assert.equal(Number(finalCounts.chapter_count),0);assert.equal(Number(finalCounts.word_count),0)
   console.log('Work engagement concurrency: 4 toggles with one notice, 4 comments counted, chapter cascade removes all 4')
 }finally{
   await Promise.all(engagementClients.map(client=>client.end()))
   await c.query('delete from public.works where id=$1',[engagementWork]);await c.query('delete from auth.users where id=any($1::uuid[])',[[engagementAuthor,...commentActors]])
 }

 const supportActor=randomUUID(),supportAdmin=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-support-race@example.invalid'),($2,'qa-support-race-admin@example.invalid')",[supportActor,supportAdmin])
 await c.query("update public.profiles set role='ADMIN' where id=$1",[supportAdmin])
 const supportClients=Array.from({length:4},()=>pg.getPgClient()),staffClient=pg.getPgClient()
 try{
   await Promise.all([...supportClients,staffClient].map(client=>client.connect()))
   for(const client of supportClients){await client.query("select set_config('request.jwt.claim.sub',$1,false)",[supportActor]);await client.query('set role authenticated')}
   await staffClient.query("select set_config('request.jwt.claim.sub',$1,false)",[supportAdmin]);await staffClient.query('set role authenticated')
   const submissions=await Promise.all(supportClients.map(client=>client.query("select public.create_support_ticket('BUG','QA concurrent support','Synthetic repeated report') id")))
   const id=submissions[0].rows[0].id
   assert.equal(new Set(submissions.map(x=>x.rows[0].id)).size,1)
   const replies=await Promise.all(supportClients.map(client=>client.query("select public.reply_support_ticket($1,'Repeated synthetic message') id",[id])))
   assert.equal(new Set(replies.map(x=>x.rows[0].id)).size,1)
   await staffClient.query('begin')
   await staffClient.query("select public.support_staff_update_ticket($1,'CLOSED',null,false)",[id])
   const racingReply=supportClients[0].query("select public.reply_support_ticket($1,'Synthetic late reply')",[id]).then(()=>null,e=>e)
   await new Promise(r=>setTimeout(r,75))
   await staffClient.query('commit')
   const rejected=await racingReply;assert.equal(rejected?.message,'TICKET_CLOSED')
   assert.equal((await c.query("select status from public.support_tickets where id=$1",[id])).rows[0].status,'CLOSED')
   assert.equal(Number((await c.query("select count(*) from public.support_ticket_messages where ticket_id=$1",[id])).rows[0].count),2)
   console.log('Support concurrency: 4 identical ticket requests, 4 identical replies, and locked close rejects late reply')
 }finally{
   await Promise.all([...supportClients,staffClient].map(client=>client.end()))
   await c.query('delete from auth.users where id in ($1,$2)',[supportActor,supportAdmin])
 }

 const proposalActor=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-proposal-race@example.invalid')",[proposalActor])
 const proposalClients=Array.from({length:8},()=>pg.getPgClient())
 try{
   await Promise.all(proposalClients.map(async client=>{await client.connect();await client.query("select set_config('request.jwt.claim.sub',$1,false)",[proposalActor]);await client.query('set role authenticated')}))
   const submissions=await Promise.all(proposalClients.map(client=>client.query("select public.nova_submit_ad_request('QA','qa@example.invalid','Concurrent proposal','https://example.invalid','FEED',null) id")))
   assert.equal(new Set(submissions.map(x=>x.rows[0].id)).size,1)
   assert.equal(Number((await c.query('select count(*) from public.ad_requests where requester_id=$1',[proposalActor])).rows[0].count),1)
   assert.equal(Number((await c.query("select count(*) from public.rate_limit_events where actor_id=$1 and bucket='AD_REQUEST'",[proposalActor])).rows[0].count),1)
   console.log('Ad request concurrency: 8 simultaneous retries, one proposal and quota event')
 }finally{await Promise.all(proposalClients.map(client=>client.end()));await c.query('delete from public.ad_requests where requester_id=$1',[proposalActor]);await c.query('delete from auth.users where id=$1',[proposalActor])}
 const testCampaign=randomUUID(),metricNet='e'.repeat(64),metricVisitor='f'.repeat(64)
 await c.query("insert into public.ad_campaigns(id,advertiser_name,title,target_url,status) values($1,'QA','Concurrent synthetic','https://example.invalid','ACTIVE')",[testCampaign])
 const metricClients=Array.from({length:8},()=>pg.getPgClient())
 try{
   await Promise.all(metricClients.map(async client=>{await client.connect();await client.query('set role service_role')}))
   const additions=await Promise.all(metricClients.map(client=>client.query("select public.nova_record_ad_metric($1,'IMPRESSION',$2,$3) ok",[testCampaign,metricNet,metricVisitor])))
   assert.equal(additions.filter(x=>x.rows[0].ok).length,1)
   assert.equal(Number((await c.query('select impressions from public.ad_campaigns where id=$1',[testCampaign])).rows[0].impressions),1)
   console.log('Sponsored concurrency: 8 synthetic simultaneous events, one count')
 }finally{await Promise.all(metricClients.map(client=>client.end()));await c.query('delete from public.ad_campaigns where id=$1',[testCampaign]);await c.query('delete from nova_security.ad_metric_windows where network_key=$1',[metricNet])}
 // Concurrent reversed-direction follow/block with independent DB sessions.
 // Synthetic accounts in the disposable local database only.
 const socialA=randomUUID(),socialB=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-social-race-a@example.invalid'),($2,'qa-social-race-b@example.invalid')",[socialA,socialB])
 const followClient=pg.getPgClient(),blockClient=pg.getPgClient()
 await Promise.all([followClient.connect(),blockClient.connect()])
 try {
   for(const [client,id] of [[followClient,socialB],[blockClient,socialA]]){
     await client.query("select set_config('request.jwt.claim.sub',$1,false)",[id])
     await client.query('set role authenticated')
   }
   for(let i=0;i<10;i++){
     const outcomes=await Promise.allSettled([
       followClient.query('select public.toggle_user_subscription($1) ok',[socialA]),
       blockClient.query('select public.toggle_user_block($1) ok',[socialB])
     ])
     assert.equal(outcomes[1].status,'fulfilled');assert.equal(outcomes[1].value.rows[0].ok,true)
     if(outcomes[0].status==='rejected') assert.equal(outcomes[0].reason.code,'42501')
     const conflict=(await c.query('select count(*)::int n from public.user_subscriptions where subscriber_id=$1 and author_id=$2',[socialB,socialA])).rows[0].n
     assert.equal(conflict,0)
     assert.equal((await blockClient.query('select public.toggle_user_block($1) ok',[socialB])).rows[0].ok,false)
   }
 } finally {await Promise.all([followClient.end(),blockClient.end()]);await c.query('delete from auth.users where id in ($1,$2)',[socialA,socialB])}
 console.log('Social concurrency: 10 reversed-direction races, 0 conflicting follows')

 console.log('QA report integrity assertions: synthetic data rolled back')
 // Real views and RLS on synthetic works, not a mock REST response.
 const author=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-seo@example.invalid')",[author])
 assert.equal((await c.query("select role from public.profiles where id=$1",[author])).rows[0].role,'USER')
 for(const [title,visibility,status] of [['Public QA','PUBLIC','ONGOING'],['Private QA','PRIVATE','ONGOING'],['Unlisted QA','UNLISTED','ONGOING'],['Registered QA','REGISTERED','ONGOING'],['Draft QA','PUBLIC','DRAFT']]){
   await c.query("insert into public.works(creator_id,title,rating,visibility,status,published_at) values($1,$2,'GENERAL',$3,$4,now())",[author,title,visibility,status])
 }
 await c.query('set role anon')
 try {
   const {rows}=await c.query("select id,title,summary,language,visibility,status,author_username,author_display_name,fandoms,tags,published_at,updated_at from public.public_work_cards where visibility='PUBLIC' and status in ('ONGOING','COMPLETE','HIATUS') and published_at is not null")
   assert.deepEqual(rows.map(x=>x.title),['Public QA'])
   assert.equal(rows[0].author_username,'qa_seo')
   assert.equal('content' in rows[0],false)
   console.log('SEO database assertions: 4')
 } finally {await c.query('reset role')}
 // Age restriction stage: use fictional placeholders only; no adult material.
 const rated={}
 for(const rating of ['TEEN','MATURE','EXPLICIT','NOT_RATED']){
   const id=randomUUID();rated[rating]=id
   await c.query("insert into public.works(id,creator_id,title,rating,visibility,status,published_at) values($1,$2,$3,$4,'PUBLIC','ONGOING',now())",[id,author,'Synthetic rating '+rating,rating])
   await c.query("insert into public.chapters(work_id,chapter_number,title,content,status,published_at) values($1,1,'Placeholder','Fictional harmless QA text','PUBLISHED',now())",[id])
 }
 await c.query("update public.profiles set featured_work_id=$1 where id=$2",[rated.EXPLICIT,author])
 await c.query("set role anon")
 try{
   // Disabled flag retains the existing public behavior in the isolated fixture.
   assert.equal((await c.query('select public.can_read_work($1) ok',[rated.EXPLICIT])).rows[0].ok,true)
 }finally{await c.query("reset role")}
 const seriesId=randomUUID()
 await c.query("insert into public.series(id,owner_id,title,visibility) values($1,$2,'Synthetic Series','PUBLIC')",[seriesId,author])
 await c.query('update nova_security.public_age_guard set enabled=true where singleton')
 await c.query("set role anon")
 try{
   for(const rating of ['MATURE','EXPLICIT','NOT_RATED']){
     assert.equal((await c.query('select public.can_read_work($1) ok',[rated[rating]])).rows[0].ok,false)
     assert.equal((await c.query('select count(*)::int n from public.chapters where work_id=$1',[rated[rating]])).rows[0].n,0)
     await assert.rejects(c.query('select public.get_work_detail($1)',[rated[rating]]),/WORK_NOT_FOUND/)
   }
   assert.equal((await c.query('select public.can_read_work($1) ok',[rated.TEEN])).rows[0].ok,true)
   const detail=(await c.query('select public.get_work_detail($1) detail',[rated.TEEN])).rows[0].detail
   assert.equal(detail.work.subscribed,false)
   assert.equal(detail.chapters.length,1)

   const profile=(await c.query("select public.get_public_profile('qa_seo') profile")).rows[0].profile
   assert.equal(profile.works.some(w=>w.id===rated.TEEN),true)
   assert.equal(profile.works.some(w=>[rated.MATURE,rated.EXPLICIT,rated.NOT_RATED].includes(w.id)),false)
   assert.equal(profile.profile.featured_work_id,null)
   assert.equal(profile.featured_work,null)
   assert.equal(profile.stats.works,2)
   assert.equal(profile.series[0].slug,seriesId)
   const search=(await c.query("select id from public.search_works('Synthetic rating')")).rows
   assert.deepEqual(search.map(w=>w.id),[rated.TEEN])
 }finally{await c.query("reset role")}
 const reader=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-age-reader@example.invalid')",[reader])
 await c.query("select set_config('request.jwt.claim.sub',$1,false)",[reader])
 await c.query('set role authenticated')
 try{
   assert.equal((await c.query('select public.can_read_work($1) ok',[rated.EXPLICIT])).rows[0].ok,false)
 }finally{await c.query('reset role')}
 await c.query("select set_config('request.jwt.claim.sub',$1,false)",[author])
 await c.query('set role authenticated')
 try{
   assert.equal((await c.query('select public.can_read_work($1) ok',[rated.EXPLICIT])).rows[0].ok,true)
 }finally{await c.query('reset role')}
 await c.query("select set_config('request.jwt.claim.sub','',false)")
 await c.query('update nova_security.public_age_guard set enabled=false where singleton')
 console.log('Staged public age guard assertions: 22')
 // Defensive tests: cross-account objects and inert injection-like input in local QA only.
 let securityChecks=0
 const privateWork=(await c.query("select id from public.works where title='Private QA'")).rows[0].id
 await c.query("select set_config('request.jwt.claim.sub',$1,false)",[author])
 await c.query('set role authenticated')
 let draftId
 try{
   draftId=(await c.query("select public.create_writer_draft('Private synthetic draft','QA chapter','<p>Harmless fixture text</p>','{}'::jsonb,3) id")).rows[0].id.id
   assert.equal(typeof draftId,'string');securityChecks++
   assert.equal((await c.query('select count(*)::int n from public.drafts where id=$1',[draftId])).rows[0].n,1);securityChecks++
 }finally{await c.query('reset role')}
 await c.query("select set_config('request.jwt.claim.sub',$1,false)",[reader])
 await c.query('set role authenticated')
 try {
   assert.equal((await c.query('select count(*)::int n from public.works where id=$1',[privateWork])).rows[0].n,0);securityChecks++
   await assert.rejects(c.query('select public.get_work_detail($1)',[privateWork]),/WORK_NOT_FOUND/);securityChecks++
   await assert.rejects(c.query("update public.works set title='Unauthorized change' where id=$1",[privateWork]),e=>e.code==='42501');securityChecks++
   await assert.rejects(c.query("insert into public.works(creator_id,title,rating) values($1,'Impersonation','GENERAL')",[author]),e=>e.code==='42501');securityChecks++
   assert.equal((await c.query('select count(*)::int n from public.drafts where id=$1',[draftId])).rows[0].n,0);securityChecks++
   assert.equal((await c.query('select count(*)::int n from public.draft_chapters where draft_id=$1',[draftId])).rows[0].n,0);securityChecks++
   await assert.rejects(c.query('select public.get_writer_draft($1)',[draftId]),/DRAFT_NOT_FOUND|NOT_OWNER|FORBIDDEN|42501/);securityChecks++
   await assert.rejects(c.query("update public.drafts set title='Unauthorized change' where id=$1",[draftId]),e=>e.code==='42501');securityChecks++
   await assert.rejects(c.query('select public.writer_beta_preview($1)',[randomUUID()]),/INVITE_NOT_CLAIMED/);securityChecks++
   assert.equal((await c.query('select count(*)::int n from public.user_preferences where user_id=$1',[author])).rows[0].n,0);securityChecks++
   // A role change must fail or be neutralized by database guard.
   try{await c.query("update public.profiles set role='ADMIN' where id=$1",[reader])}catch(e){assert.equal(e.code,'42501')}
   assert.equal((await c.query('select role from public.profiles where id=$1',[reader])).rows[0].role,'USER');securityChecks++
   await assert.rejects(c.query('select public.admin_users($1,1,0)',['QA']),/ADMIN_ONLY|STAFF_ONLY|AUTH_REQUIRED/);securityChecks++
   for(const value of ["QA' OR 'x'='x","QA\\test","QA; -- comment","QA'","QA_ç漢字"]){
     const {rows}=await c.query('select id from public.search_works($1)',[value])
     assert.equal(rows.some(r=>r.id===privateWork),false);securityChecks++
   }
   await assert.rejects(c.query("select public.get_public_profile($1)",["QA' OR 'x'='x"]),/PROFILE_NOT_FOUND/);securityChecks++
 }finally{await c.query('reset role')}
 assert.equal((await c.query("select title from public.works where id=$1",[privateWork])).rows[0].title,'Private QA');securityChecks++
 assert.equal((await c.query("select title from public.drafts where id=$1",[draftId])).rows[0].title,'Private synthetic draft');securityChecks++
 await c.query("select set_config('request.jwt.claim.sub','',false)")
 console.log('Defensive SQL injection/IDOR/RLS assertions:',securityChecks)




 // Isolated native DB concurrency: the service owner budget limits
 // four simultaneous cleanup requests to two distinct pending leases.
 const mediaOwner=randomUUID(),mediaAssets=Array.from({length:5},()=>randomUUID())
 await c.query("insert into auth.users(id,email) values($1,'qa-retired-race@example.invalid')",[mediaOwner])
 for(const asset of mediaAssets){
   await c.query("insert into storage.objects(bucket_id,name) values('nova-profile-media-private',$1)",[mediaOwner+'/avatar/'+asset+'/poster.webp'])
   await c.query('set role service_role')
   try{await c.query("select public.nova_bind_profile_media($1,'avatar',$2,200,200,1,0)",[mediaOwner,asset])}
   finally{await c.query('reset role')}
 }
 const cleanupClients=Array.from({length:4},()=>pg.getPgClient())
 try{
   await Promise.all(cleanupClients.map(async client=>{await client.connect();await client.query('set role service_role')}))
   const replies=await Promise.all(cleanupClients.map(client=>client.query('select * from public.nova_claim_retired_profile_media($1)',[mediaOwner])))
   const leased=replies.flatMap(reply=>reply.rows)
   assert.equal(leased.length,2)
   assert.equal(new Set(leased.map(row=>row.asset_id)).size,2)
   assert.equal(leased.every(row=>mediaAssets.slice(0,4).includes(row.asset_id)),true)
   assert.equal(leased.every(row=>row.poster_path===mediaOwner+'/avatar/'+row.asset_id+'/poster.webp'&&row.animation_path===null),true)
   assert.equal((await c.query('select count(*)::int n from nova_profile_media.asset_history where owner_id=$1 and lease_until>clock_timestamp()',[mediaOwner])).rows[0].n,2)
   assert.equal((await cleanupClients[0].query('select * from public.nova_claim_retired_profile_media($1)',[mediaOwner])).rows.length,0)
   await c.query("update nova_profile_media.asset_history set lease_until=clock_timestamp()-interval '1 second' where owner_id=$1 and lease_id is not null",[mediaOwner])
   const retry=(await cleanupClients[0].query('select * from public.nova_claim_retired_profile_media($1)',[mediaOwner])).rows
   assert.equal(retry.length,2)
   assert.deepEqual(new Set(retry.map(row=>row.asset_id)),new Set(leased.map(row=>row.asset_id)))
   assert.equal(retry.every(row=>!leased.some(old=>old.lease_id===row.lease_id)),true)
   assert.equal((await cleanupClients[0].query('select public.nova_ack_retired_profile_media($1,$2,$3) ok',[mediaOwner,leased[0].asset_id,leased[0].lease_id])).rows[0].ok,false)
   console.log('QA retired media concurrent claims: 10 assertions; four calls/2 leases and expiry recovery')
 }finally{await Promise.all(cleanupClients.map(client=>client.end()))}

 // Two interleavings at the upload expiry boundary. The binding
 // transaction owns the history row before expiry; the cleanup worker
 // skips it. In the opposite order, the tombstone wins and bind aborts.
 const stageOwner=randomUUID(),stageA=randomUUID(),stageB=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-stage-race@example.invalid')",[stageOwner])
 for(const asset of [stageA,stageB]){
  await c.query("select public.nova_stage_profile_media($1,'avatar',$2,false)",[stageOwner,asset])
  await c.query("insert into storage.objects(bucket_id,name) values('nova-profile-media-private',$1)",[stageOwner+'/avatar/'+asset+'/poster.webp'])
 }
 const stageClients=[pg.getPgClient(),pg.getPgClient()]
 try{
  const [binder,reclaimer]=stageClients
  await Promise.all(stageClients.map(async client=>{await client.connect();await client.query('set role service_role')}))
  await c.query("update nova_profile_media.asset_history set staged_until=clock_timestamp()+interval '1 second' where asset_id=$1",[stageA])
  await binder.query('begin')
  await binder.query("select public.nova_bind_profile_media($1,'avatar',$2,200,200,1,0)",[stageOwner,stageA])
  await new Promise(resolve=>setTimeout(resolve,1200))
  assert.equal((await reclaimer.query("select * from public.nova_claim_retired_profile_media($1)",[stageOwner])).rows.length,0)
  await binder.query('commit')
  assert.equal((await reclaimer.query("select * from public.nova_claim_retired_profile_media($1)",[stageOwner])).rows.length,0)
  assert.equal((await c.query("select asset_id from public.profile_media_assets where owner_id=$1",[stageOwner])).rows[0].asset_id,stageA)
  await c.query("update nova_profile_media.asset_history set staged_until=clock_timestamp()-interval '1 second' where asset_id=$1",[stageB])
  await reclaimer.query('begin')
  const doomed=(await reclaimer.query("select * from public.nova_claim_retired_profile_media($1)",[stageOwner])).rows
  assert.equal(doomed.length,1);assert.equal(doomed[0].asset_id,stageB)
  const lateBind=assert.rejects(binder.query("select public.nova_bind_profile_media($1,'avatar',$2,200,200,1,0)",[stageOwner,stageB]),/PROFILE_MEDIA_ASSET_REUSE/)
  await new Promise(resolve=>setTimeout(resolve,80));await reclaimer.query('commit');await lateBind
  assert.equal((await c.query("select asset_id from public.profile_media_assets where owner_id=$1",[stageOwner])).rows[0].asset_id,stageA)
  assert.equal((await c.query("select count(*)::int n from nova_profile_media.asset_history where asset_id=$1 and staged_until is null and retired_at is not null",[stageB])).rows[0].n,1)
  console.log('QA staged profile media race: 8 assertions; bind-first and claim-first')
 }finally{await Promise.all(stageClients.map(client=>client.end()))}


 // Native cover lifecycle race: binding and reclamation contend on the
 // same asset-history row, never on a guessed Storage listing.
 const coverOwner=randomUUID(),coverWork=randomUUID(),coverA=randomUUID(),coverB=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-cover-race@example.invalid')",[coverOwner])
 await c.query("insert into public.works(id,creator_id,title,rating,status,visibility) values($1,$2,'Cover race','GENERAL','DRAFT','PRIVATE')",[coverWork,coverOwner])
 for(const asset of [coverA,coverB]){
   await c.query("select public.nova_stage_work_cover($1,$2,'front',$3)",[coverOwner,coverWork,asset])
   const base=coverOwner+'/'+coverWork+'/'+asset
   await c.query("insert into storage.objects(bucket_id,name) values('nova-work-covers-private',$1),('nova-work-covers-private',$2)",[base+'/display.webp',base+'/thumb.webp'])
 }
 const coverClients=[pg.getPgClient(),pg.getPgClient()]
 try{
  const [binder,reclaimer]=coverClients
  await Promise.all(coverClients.map(async client=>{await client.connect();await client.query('set role service_role')}))
  await c.query("update nova_work_cover_private.asset_history set staged_until=clock_timestamp()+interval '1 second' where asset_id=$1",[coverA])
  await binder.query('begin')
  await binder.query("select public.nova_bind_work_cover($1,$2,'front',$3,400,600,'#112233')",[coverOwner,coverWork,coverA])
  await new Promise(resolve=>setTimeout(resolve,1200))
  assert.equal((await reclaimer.query("select * from public.nova_claim_retired_work_cover($1)",[coverOwner])).rows.length,0)
  await binder.query('commit')
  assert.equal((await reclaimer.query("select * from public.nova_claim_retired_work_cover($1)",[coverOwner])).rows.length,0)
  assert.equal((await c.query("select asset_id from public.work_cover_assets where work_id=$1",[coverWork])).rows[0].asset_id,coverA)
  await c.query("update nova_work_cover_private.asset_history set staged_until=clock_timestamp()-interval '1 second' where asset_id=$1",[coverB])
  await reclaimer.query('begin')
  const doomed=(await reclaimer.query("select * from public.nova_claim_retired_work_cover($1)",[coverOwner])).rows
  assert.equal(doomed.length,1);assert.equal(doomed[0].asset_id,coverB)
  const lateBind=assert.rejects(binder.query("select public.nova_bind_work_cover($1,$2,'front',$3,400,600,'#112233')",[coverOwner,coverWork,coverB]),/WORK_COVER_ASSET_REUSE/)
  await new Promise(resolve=>setTimeout(resolve,80));await reclaimer.query('commit');await lateBind
  assert.equal((await c.query("select asset_id from public.work_cover_assets where work_id=$1",[coverWork])).rows[0].asset_id,coverA)
  assert.equal((await c.query("select count(*)::int n from nova_work_cover_private.asset_history where asset_id=$1 and staged_until is null and retired_at is not null",[coverB])).rows[0].n,1)
  console.log('QA staged cover race: 8 assertions; bind-first and claim-first')
 }finally{await Promise.all(coverClients.map(client=>client.end()))}

 const shelfActor=randomUUID(),shelfOne=randomUUID(),shelfTwo=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-shelf-race@example.invalid')",[shelfActor])
 await c.query("insert into public.works(id,creator_id,title,rating,status,visibility) values($1,$3,'One','GENERAL','ONGOING','PUBLIC'),($2,$3,'Two','GENERAL','ONGOING','PUBLIC')",[shelfOne,shelfTwo,shelfActor])
 const shelfClients=[pg.getPgClient(),pg.getPgClient()]
 try{
  await Promise.all(shelfClients.map(async client=>{await client.connect();await client.query("select set_config('request.jwt.claim.sub',$1,false)",[shelfActor]);await client.query('set role authenticated')}))
  const revisions=await Promise.all(shelfClients.map((client,i)=>client.query("select public.nova_save_shelf_order($1,'profile',$2,0) data",[shelfActor,i===0?[shelfOne,shelfTwo]:[shelfTwo,shelfOne]])))
  const values=revisions.map(x=>x.rows[0].data)
  assert.equal(values.filter(x=>x.state==='saved').length,1);assert.equal(values.filter(x=>x.state==='conflict').length,1)
  assert.equal(values.every(x=>x.revision===1),true)
  const persisted=(await shelfClients[0].query("select public.nova_get_shelf_order($1,'profile') data",[shelfActor])).rows[0].data
  assert.deepEqual(persisted.ids,values.find(x=>x.state==='saved').ids);assert.equal(persisted.revision,1)
  console.log('QA shelf order concurrency: 5 assertions; first insert conflict preserved')
 }finally{await Promise.all(shelfClients.map(client=>client.end()))}
 const copyActor=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-copy-race@example.invalid')",[copyActor])
 const copyClients=[pg.getPgClient(),pg.getPgClient()]
 const pref={mode:'dark',palette:'noir',frame:'victorian',background:null,effects:'reduced',surprises:false}
 try{
  await Promise.all(copyClients.map(async client=>{await client.connect();await client.query("select set_config('request.jwt.claim.sub',$1,false)",[copyActor]);await client.query('set role authenticated')}))
  const [first,second]=copyClients
  const firstResults=await Promise.all(copyClients.map((client,i)=>client.query("select public.nova_write_appearance_copy($1,0,'save',$2::jsonb) data",[copyActor,{...pref,palette:i?'astral':'noir'}])))
  const values=firstResults.map(x=>x.rows[0].data)
  assert.equal(values.filter(x=>x.state==='saved').length,1);assert.equal(values.filter(x=>x.state==='conflict').length,1)
  assert.equal(values.every(x=>x.revision===1),true)
  assert.deepEqual((await first.query('select public.nova_get_appearance_copy($1) data',[copyActor])).rows[0].data.prefs,values.find(x=>x.state==='saved').prefs)
  await first.query('begin')
  const cleared=(await first.query("select public.nova_write_appearance_copy($1,1,'clear',null) data",[copyActor])).rows[0].data
  assert.equal(cleared.state,'empty')
  let finished=false
  const stale=second.query("select public.nova_write_appearance_copy($1,1,'save',$2::jsonb) data",[copyActor,pref]).finally(()=>{finished=true})
  await new Promise(r=>setTimeout(r,80));assert.equal(finished,false)
  await first.query('commit')
  assert.deepEqual((await stale).rows[0].data,{state:'conflict',revision:2})
  assert.deepEqual((await second.query('select public.nova_get_appearance_copy($1) data',[copyActor])).rows[0].data,{state:'empty',revision:2,prefs:null})
  console.log('QA appearance copy concurrency: 8 assertions; first insert and clear versus stale save')
 }finally{await Promise.all(copyClients.map(client=>client.end()))}
 const blockOwner=randomUUID(),blockPeer=randomUUID()
 await c.query("insert into auth.users(id,email) values($1,'qa-block-owner@example.invalid'),($2,'qa-block-peer@example.invalid')",[blockOwner,blockPeer])
 const blockClients=[pg.getPgClient(),pg.getPgClient()]
 try{
  await Promise.all(blockClients.map(async client=>{await client.connect();await client.query("select set_config('request.jwt.claim.sub',$1,false)",[blockOwner]);await client.query('set role authenticated')}))
  const set=(client,value)=>client.query('select public.nova_set_user_block($1,$2,$3) data',[blockOwner,blockPeer,value])
  const blocked=await Promise.all(blockClients.map(client=>set(client,true)))
  assert.equal(blocked.every(r=>r.rows[0].data===true),true)
  assert.equal((await c.query('select count(*)::int n from public.user_blocks where blocker_id=$1 and blocked_id=$2',[blockOwner,blockPeer])).rows[0].n,1)
  const unblocked=await Promise.all(blockClients.map(client=>set(client,false)))
  assert.equal(unblocked.every(r=>r.rows[0].data===false),true)
  assert.equal((await c.query('select count(*)::int n from public.user_blocks where blocker_id=$1 and blocked_id=$2',[blockOwner,blockPeer])).rows[0].n,0)
  console.log('QA desired block state race: 4 assertions, duplicated actions stay idempotent')
 }finally{await Promise.all(blockClients.map(client=>client.end()))}
 const inviteOwner=randomUUID(),invitePeer=randomUUID(),inviteWork=randomUUID(),inviteDraft=randomUUID(),otherDraft=randomUUID()
 await c.query("insert into auth.users(id,email,raw_user_meta_data) values($1,'qa-invite-race-owner@example.invalid',$3::jsonb),($2,'qa-invite-race-peer@example.invalid',$4::jsonb)",[inviteOwner,invitePeer,JSON.stringify({username:'qa_invite_race_owner'}),JSON.stringify({username:'qa_invite_race_peer'})])
 await c.query("insert into public.works(id,creator_id,title,rating,visibility,status) values($1,$2,'QA invite race','GENERAL','PRIVATE','ONGOING')",[inviteWork,inviteOwner])
 await c.query("insert into public.drafts(id,user_id,title) values($1,$3,'QA invite draft'),($2,$3,'QA blocked race')",[inviteDraft,otherDraft,inviteOwner])
 const inviteClients=[pg.getPgClient(),pg.getPgClient()]
 try{
  await Promise.all(inviteClients.map(async client=>{await client.connect();await client.query("select set_config('request.jwt.claim.sub',$1,false)",[inviteOwner]);await client.query('set role authenticated')}))
  const workReplies=await Promise.all(inviteClients.map(client=>client.query("select public.invite_work_collaborator($1,'qa_invite_race_peer','REVIEWER') recipient",[inviteWork])))
  assert.equal(workReplies.every(r=>r.rows[0].recipient===invitePeer),true)
  await Promise.all(inviteClients.map(client=>client.query("select public.invite_draft_collaborator($1,'qa_invite_race_peer','BETA_READER')",[inviteDraft])))
  assert.equal((await c.query("select count(*)::int n from public.notifications where user_id=$1 and type='COLLAB_INVITE'",[invitePeer])).rows[0].n,1)
  assert.equal((await c.query("select count(*)::int n from public.notifications where user_id=$1 and type='DRAFT_COLLAB_INVITE'",[invitePeer])).rows[0].n,1)
  assert.equal((await c.query("select count(*)::int n from public.rate_limit_events where actor_id=$1 and bucket='COLLAB_INVITE'",[inviteOwner])).rows[0].n,2)
  const [first,second]=inviteClients
  await first.query('begin')
  await first.query('select public.nova_set_user_block($1,$2,true)',[inviteOwner,invitePeer])
  let inviteFinished=false
  const pending=second.query("select public.invite_draft_collaborator($1,'qa_invite_race_peer','BETA_READER')",[otherDraft]).then(()=>({ok:true}),e=>({ok:false,code:e.code})).finally(()=>{inviteFinished=true})
  await new Promise(r=>setTimeout(r,80));assert.equal(inviteFinished,false)
  await first.query('commit')
  assert.deepEqual(await pending,{ok:false,code:'P0002'})
  assert.equal((await c.query('select count(*)::int n from public.draft_collaborators where draft_id=$1',[otherDraft])).rows[0].n,0)
  console.log('QA collaboration invite races: 7 assertions; duplicate work/draft invite and block-first serialization')
 }finally{await Promise.all(inviteClients.map(client=>client.end()))}
 if(process.argv.includes('--audit')){
   const result=await c.query(`select p.proname,pg_get_function_identity_arguments(p.oid) as args,
     has_function_privilege('anon',p.oid,'EXECUTE') anon,
     has_function_privilege('authenticated',p.oid,'EXECUTE') authenticated,
     p.proconfig as config, l.lanname as language
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang
     where n.nspname='public' and p.prosecdef order by p.proname,args`)
   console.log('AUDIT '+JSON.stringify(result.rows))
 }

} catch(e) { console.error('FAILED',active,e.message,e.code,e.position,e.detail,e.hint); process.exitCode=1 }
finally {if(c) await c.end(); await pg.stop()}
