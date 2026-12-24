-- The supported clients publish and like through RPCs, not direct post writes.
-- Preserve existing posts/media and history; do not rewrite old records.
revoke insert,update,delete on public.community_posts,public.post_likes from public,anon,authenticated;
revoke execute on function public.sync_post_like_counter(),public.sync_post_comment_counter() from public,anon,authenticated;

-- Preserve the original five-new-posts/five-minutes rate limit, but stop
-- fingerprinting only the body (distinct polls/media may share text).
create function public.nova_guard_community_post_rate()
returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$begin
 perform public.consume_rate_limit(new.author_id,'COMMUNITY_POST',5,300,null);
 return new;
end $$;
revoke execute on function public.nova_guard_community_post_rate() from public,anon,authenticated;
drop trigger community_posts_archive_guard on public.community_posts;
create trigger community_posts_archive_guard before insert on public.community_posts
 for each row execute function public.nova_guard_community_post_rate();

create or replace function public.create_community_post(
 post_body text, post_images text[] default array[]::text[],
 post_visibility text default 'PUBLIC', poll_question_input text default null,
 poll_options_input text[] default array[]::text[]
)
returns uuid language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid(); new_id uuid; image text; object_name text; bucket text;
 body_value text:=btrim(coalesce(post_body,'')); question text:=nullif(btrim(coalesce(poll_question_input,'')),'');
 images text[]:=coalesce(post_images,array[]::text[]); options text[]:=coalesce(poll_options_input,array[]::text[]);
 normalized_options text[]; pos int:=0; option_text text;
begin
 if uid is null or not exists(select 1 from public.profiles where id=uid and status='ACTIVE') then
  raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 if post_visibility is null or post_visibility not in ('PUBLIC','FOLLOWERS') then raise exception 'INVALID_VISIBILITY' using errcode='22023';end if;
 if char_length(body_value)>12000 then raise exception 'POST_TOO_LONG' using errcode='22023';end if;
 if cardinality(images)>4 then raise exception 'TOO_MANY_IMAGES' using errcode='22023';end if;
 if question is null and cardinality(options)>0 then raise exception 'POLL_QUESTION_REQUIRED' using errcode='22023';end if;
 if question is not null then
  if char_length(question)>300 or cardinality(options) not between 2 and 8 then raise exception 'INVALID_POLL' using errcode='22023';end if;
  if exists(select 1 from unnest(options) as o(value) where char_length(btrim(coalesce(value,''))) not between 1 and 180)
   or (select count(distinct lower(btrim(value))) from unnest(options) as o(value))<>cardinality(options) then raise exception 'INVALID_POLL_OPTIONS' using errcode='22023';end if;
  select array_agg(btrim(value) order by index) into normalized_options from unnest(options) with ordinality as o(value,index);
 else normalized_options:=array[]::text[];end if;
 if body_value='' and cardinality(images)=0 and question is null then raise exception 'EMPTY_POST' using errcode='22023';end if;
 if (select count(distinct value) from unnest(images) as i(value))<>cardinality(images) then raise exception 'INVALID_IMAGES' using errcode='22023';end if;
 foreach image in array images loop
  bucket:=null;object_name:=null;
  -- Private route requires an object in the caller's own folder.
  if image~'^/api/post-media/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp|gif)$' then
   bucket:='post-media-private';object_name:=substr(image,length('/api/post-media/')+1);
  elsif post_visibility='PUBLIC' and image~'^https://(uacbnfuabmfcbavfgjmo|oslelydgmdixdpzvpimq)\.supabase\.co/storage/v1/object/public/post-media/[0-9a-f-]{36}/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,90}$' then
   bucket:='post-media';object_name:=split_part(image,'/public/post-media/',2);
  end if;
  if bucket is null or split_part(object_name,'/',1)<>uid::text
    or not exists(select 1 from storage.objects o where o.bucket_id=bucket and o.name=object_name)
  then raise exception 'INVALID_POST_IMAGE' using errcode='22023';end if;
 end loop;
 -- Account-level lock makes exact retries idempotent without consuming quota.
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':nova-post-create',20261224));
 select p.id into new_id from public.community_posts p where p.author_id=uid and p.deleted_at is null
  and p.created_at>=clock_timestamp()-interval '30 seconds' and p.body=body_value and p.image_urls=images
  and p.visibility=post_visibility and p.poll_question is not distinct from question
  and coalesce((select array_agg(o.option_text::text order by o.position) from public.post_poll_options o where o.post_id=p.id),array[]::text[])=normalized_options
  order by p.created_at desc limit 1;
 if found then return new_id;end if;
 -- The existing trigger quota is retained, and applied once on actual insertion.
 insert into public.community_posts(author_id,body,image_urls,poll_question,visibility)
 values(uid,body_value,images,question,post_visibility) returning id into new_id;
 foreach option_text in array normalized_options loop
  pos:=pos+1;insert into public.post_poll_options(post_id,option_text,position) values(new_id,option_text,pos);
 end loop;
 return new_id;
end $$;
revoke execute on function public.create_community_post(text,text[],text,text,text[]) from public,anon;
grant execute on function public.create_community_post(text,text[],text,text,text[]) to authenticated;

create or replace function public.toggle_post_like(target_post uuid)
returns boolean language plpgsql security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid();author uuid;
begin
 if uid is null or not exists(select 1 from public.profiles where id=uid and status='ACTIVE') then
  raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':'||coalesce(target_post::text,''),202612248));
 delete from public.post_likes where post_id=target_post and user_id=uid;
 if found then return false;end if;
 select author_id into author from public.community_posts where id=target_post and deleted_at is null;
 if author is null then raise exception 'POST_NOT_FOUND' using errcode='P0002';end if;
 perform pg_advisory_xact_lock(hashtextextended(least(uid,author)::text||':'||greatest(uid,author)::text,202612245));
 if not public.can_read_post(target_post) or exists(select 1 from public.user_blocks b where
    (b.blocker_id=uid and b.blocked_id=author) or (b.blocker_id=author and b.blocked_id=uid)) then
  raise exception 'POST_NOT_FOUND' using errcode='P0002';end if;
 perform public.consume_rate_limit(uid,'POST_LIKE',30,60,null);
 insert into public.post_likes(post_id,user_id) values(target_post,uid);
 return true;
end $$;
revoke execute on function public.toggle_post_like(uuid) from public,anon;
grant execute on function public.toggle_post_like(uuid) to authenticated;
