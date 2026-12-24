-- Images remain private until a chapter or authorized draft actually references
-- the owner's asset. User uploads are staged behind the Writer UI flag.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('writer-media-private','writer-media-private',false,1048576,array['image/webp']);

create table nova_security.writer_draft_image_refs(
 object_name text not null,draft_chapter_id uuid not null references public.draft_chapters(id) on delete cascade,
 primary key(object_name,draft_chapter_id)
);
create table nova_security.writer_work_image_refs(
 object_name text not null,chapter_id uuid not null references public.chapters(id) on delete cascade,
 primary key(object_name,chapter_id)
);
create index nova_writer_draft_image_chapter_idx on nova_security.writer_draft_image_refs(draft_chapter_id);
create index nova_writer_work_image_chapter_idx on nova_security.writer_work_image_refs(chapter_id);
alter table nova_security.writer_draft_image_refs enable row level security;
alter table nova_security.writer_work_image_refs enable row level security;
revoke all on nova_security.writer_draft_image_refs,nova_security.writer_work_image_refs from public,anon,authenticated,service_role;

create function nova_security.sync_writer_image_refs()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare owner_id uuid;html text;
begin
 if tg_table_name='draft_chapters' then
  select user_id into owner_id from public.drafts where id=new.draft_id;
  delete from nova_security.writer_draft_image_refs where draft_chapter_id=new.id;
  html:=new.content_html;
  insert into nova_security.writer_draft_image_refs(object_name,draft_chapter_id)
  select distinct m[1],new.id from regexp_matches(html,'src="/api/writer-media/([0-9a-f-]{36}/[0-9a-f-]{36}\.webp)"','g') m
  where split_part(m[1],'/',1)=owner_id::text on conflict do nothing;
 else
  select creator_id into owner_id from public.works where id=new.work_id;
  delete from nova_security.writer_work_image_refs where chapter_id=new.id;
  html:=new.content;
  insert into nova_security.writer_work_image_refs(object_name,chapter_id)
  select distinct m[1],new.id from regexp_matches(html,'src="/api/writer-media/([0-9a-f-]{36}/[0-9a-f-]{36}\.webp)"','g') m
  where split_part(m[1],'/',1)=owner_id::text on conflict do nothing;
 end if;
 return new;
end $$;
revoke all on function nova_security.sync_writer_image_refs() from public,anon,authenticated,service_role;
create trigger nova_sync_writer_draft_image_refs after insert or update of content_html on public.draft_chapters for each row execute function nova_security.sync_writer_image_refs();
create trigger nova_sync_writer_work_image_refs after insert or update of content on public.chapters for each row execute function nova_security.sync_writer_image_refs();

create function public.can_read_writer_image(object_name text)
returns boolean language sql stable security definer set search_path=pg_catalog,public,pg_temp
as $$
 select object_name~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
 and (
   (auth.uid() is not null and split_part(object_name,'/',1)=auth.uid()::text)
   or exists(select 1 from nova_security.writer_work_image_refs r join public.chapters c on c.id=r.chapter_id
      join public.works w on w.id=c.work_id where r.object_name=$1 and w.creator_id::text=split_part($1,'/',1)
      and c.status='PUBLISHED' and w.status<>'DRAFT' and public.can_read_work(w.id))
   or (auth.uid() is not null and exists(select 1 from nova_security.writer_draft_image_refs r
       join public.draft_chapters c on c.id=r.draft_chapter_id join public.drafts d on d.id=c.draft_id
       where r.object_name=$1 and d.user_id::text=split_part($1,'/',1)
         and (public.can_review_draft(d.id) or exists(select 1 from public.writer_beta_invites i
               where i.draft_id=d.id and i.reader_id=auth.uid() and i.status='ACTIVE' and i.expires_at>now()))))
 );
$$;
revoke execute on function public.can_read_writer_image(text) from public,anon,authenticated,service_role;
grant execute on function public.can_read_writer_image(text) to anon,authenticated;

create policy "Writer media own upload" on storage.objects for insert to authenticated
 with check(bucket_id='writer-media-private' and (storage.foldername(name))[1]=auth.uid()::text
 and name~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
 and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'));
create policy "Writer media read when authorized" on storage.objects for select to anon,authenticated
 using(bucket_id='writer-media-private' and public.can_read_writer_image(name));
-- Owner can delete unreferenced uploads; preserve media still referenced by a manuscript.
create function public.can_delete_writer_image(object_name text)
returns boolean language sql stable security definer set search_path=pg_catalog,public,pg_temp
as $$select auth.uid() is not null and split_part(object_name,'/',1)=auth.uid()::text
 and not exists(select 1 from nova_security.writer_draft_image_refs where writer_draft_image_refs.object_name=$1)
 and not exists(select 1 from nova_security.writer_work_image_refs where writer_work_image_refs.object_name=$1)
 and not exists(select 1 from public.writer_draft_versions v where v.user_id=auth.uid() and strpos(v.content_html,'/api/writer-media/'||$1)>0)$$;
revoke execute on function public.can_delete_writer_image(text) from public,anon,authenticated,service_role;
grant execute on function public.can_delete_writer_image(text) to authenticated;
create policy "Writer media delete unreferenced own object" on storage.objects for delete to authenticated
 using(bucket_id='writer-media-private' and public.can_delete_writer_image(name));
-- No update/upsert. Limit new objects per account, with an atomic quota check
-- scoped to this new bucket only. No existing storage object is changed.
create function nova_security.writer_media_upload_quota()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid();
begin
 if new.bucket_id<>'writer-media-private' then return new;end if;
 if uid is null or split_part(new.name,'/',1)<>uid::text then raise exception 'WRITER_MEDIA_AUTH_REQUIRED' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':writer-media',20261224));
 if (select count(*) from storage.objects o where o.bucket_id=new.bucket_id and split_part(o.name,'/',1)=uid::text)>=20 then
  raise exception 'WRITER_MEDIA_QUOTA' using errcode='P0001';end if;
 return new;
end $$;
revoke all on function nova_security.writer_media_upload_quota() from public,anon,authenticated,service_role;
create trigger nova_writer_media_upload_quota before insert on storage.objects for each row execute function nova_security.writer_media_upload_quota();
