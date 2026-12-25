-- Enforce an option's relationship to its own poll, even for privileged writers.
-- If legacy rows are inconsistent, stop the migration; do not delete votes.
lock table public.post_poll_options, public.post_poll_votes in share row exclusive mode;
do $$
begin
  if exists(select 1 from public.post_poll_votes v join public.post_poll_options o on o.id=v.option_id where v.post_id<>o.post_id) then
    raise exception 'NOVA_POLL_LEGACY_MISMATCH_REQUIRES_REVIEW';
  end if;
  if exists(select 1 from public.post_poll_options o left join (select option_id,count(*) as n from public.post_poll_votes group by option_id) v on v.option_id=o.id where o.vote_count<>coalesce(v.n,0)) then
    raise exception 'NOVA_POLL_LEGACY_COUNTER_REQUIRES_REVIEW';
  end if;
end $$;

alter table public.post_poll_options add constraint nova_poll_option_identity unique(post_id,id);
create index if not exists nova_poll_votes_option_idx on public.post_poll_votes(option_id);
alter table public.post_poll_votes add constraint nova_poll_vote_option_same_post
  foreign key(post_id,option_id) references public.post_poll_options(post_id,id) on delete cascade;

-- The original policy resolved the unqualified post_id to the inner options row.
alter policy poll_votes_self_insert on public.post_poll_votes with check (
  user_id=(select auth.uid()) and public.can_read_post(post_id)
  and exists(select 1 from public.post_poll_options o
             where o.id=post_poll_votes.option_id and o.post_id=post_poll_votes.post_id)
);

-- Existing web clients create polls and cast votes exclusively via vetted RPCs.
-- Do not allow clients to set vote_count or bypass the RPC's limits.
revoke insert,update,delete on public.post_poll_options,public.post_poll_votes from public,anon,authenticated;

create or replace function public.vote_post_poll(target_post uuid,target_option uuid)
returns void
language plpgsql
security definer
set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid(); old_option uuid;
begin
  if uid is null or not exists(select 1 from public.profiles p where p.id=uid and p.status='ACTIVE') then
    raise exception 'AUTH_REQUIRED' using errcode='42501';
  end if;
  -- Lock the existing poll so snapshot changes and counter updates serialize.
  -- Check visibility both before locking and again in case it changed.
  if not public.can_read_post(target_post) then raise exception 'POST_NOT_FOUND' using errcode='P0002'; end if;
  perform 1 from public.community_posts p where p.id=target_post and p.poll_question is not null for update;
  if not found or not public.can_read_post(target_post) then raise exception 'POST_NOT_FOUND' using errcode='P0002'; end if;
  if not exists(select 1 from public.post_poll_options o where o.id=target_option and o.post_id=target_post) then
    raise exception 'OPTION_NOT_FOUND' using errcode='P0002';
  end if;
  select v.option_id into old_option from public.post_poll_votes v where v.post_id=target_post and v.user_id=uid;
  if old_option=target_option then return; end if;
  -- Fixed maximum of 60 changed votes/minute per account; identical retries are no-ops.
  perform public.consume_rate_limit(uid,'POST_POLL_VOTE',60,60,null);
  delete from public.post_poll_votes where post_id=target_post and user_id=uid;
  insert into public.post_poll_votes(post_id,option_id,user_id) values(target_post,target_option,uid);
end $$;
revoke execute on function public.vote_post_poll(uuid,uuid) from public,anon;
grant execute on function public.vote_post_poll(uuid,uuid) to authenticated;
