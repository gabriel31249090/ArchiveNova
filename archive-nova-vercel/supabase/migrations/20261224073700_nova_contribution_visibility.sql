-- Keep private works and unpublished chapter metadata out of non-member collaboration hubs.
-- Direct table writes bypass the existing submit/review RPC authorization and notifications.
revoke insert,update,delete on public.work_contributions,public.contribution_reviews from public,anon,authenticated;
create or replace function public.get_collaboration_hub(target_work uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid:=auth.uid(); w public.works%rowtype; result jsonb; is_manager boolean; can_view boolean; has_invite boolean; begin
  select * into w from public.works where id=target_work and deleted_at is null;
  if w.id is null then raise exception 'WORK_NOT_FOUND' using errcode='P0002'; end if;
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  is_manager:=public.can_manage_collaboration(w.id);
  can_view:=public.can_read_work(w.id) or is_manager;
  has_invite:=exists(select 1 from public.work_collaborators c where c.work_id=w.id and c.user_id=uid and c.status='PENDING');
  -- A pending explicit invitation discloses only the title and the invite itself.
  if not can_view and not has_invite then raise exception 'WORK_NOT_FOUND' using errcode='P0002'; end if;
  select jsonb_build_object(
    'work',jsonb_build_object('id',w.id,'title',w.title,'creator_id',w.creator_id,'allow_contributions',w.allow_contributions),
    'permissions',jsonb_build_object(
      'is_owner',uid=w.creator_id,
      'can_submit',can_view and (w.allow_contributions or uid=w.creator_id),
      'can_review',is_manager,
      'can_merge',uid=w.creator_id
    ),
    'chapters',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'number',c.chapter_number,'title',c.title) order by c.chapter_number) from public.chapters c where c.work_id=w.id and (is_manager or (can_view and c.status='PUBLISHED'))),'[]'::jsonb),
    'collaborators',coalesce((
      select jsonb_agg(jsonb_build_object('user_id',c.user_id,'username',p.username::text,'display_name',coalesce(p.display_name,p.username::text),'role',c.role,'status',c.status,'created_at',c.created_at) order by c.created_at)
      from public.work_collaborators c join public.profiles p on p.id=c.user_id where c.work_id=w.id and (is_manager or c.user_id=uid)
    ),'[]'::jsonb),
    'contributions',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',c.id,'contributor_id',c.contributor_id,'username',p.username::text,'display_name',coalesce(p.display_name,p.username::text),
        'type',c.contribution_type,'title',c.title,'chapter_id',c.chapter_id,'proposed_chapter_title',c.proposed_chapter_title,'proposed_content',c.proposed_content,
        'note',c.note,'status',c.status,'created_at',c.created_at,'updated_at',c.updated_at,'merged_at',c.merged_at,
        'reviews',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'reviewer_id',r.reviewer_id,'username',rp.username::text,'display_name',coalesce(rp.display_name,rp.username::text),'verdict',r.verdict,'body',r.body,'created_at',r.created_at) order by r.created_at) from public.contribution_reviews r join public.profiles rp on rp.id=r.reviewer_id where r.contribution_id=c.id),'[]'::jsonb)
      ) order by c.created_at desc)
      from public.work_contributions c join public.profiles p on p.id=c.contributor_id
      where c.work_id=w.id and can_view and (c.contributor_id=uid or is_manager)
    ),'[]'::jsonb)
  ) into result;
  return result;
end;$$;

create or replace function public.submit_work_contribution(
  target_work uuid,
  contribution_kind text,
  contribution_title text,
  proposed_content_input text,
  proposed_chapter_title_input text default null,
  target_chapter uuid default null,
  contribution_note text default null
)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid:=auth.uid(); cid uuid; begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if contribution_kind not in ('NEW_CHAPTER','CHAPTER_EDIT') then raise exception 'INVALID_CONTRIBUTION_TYPE'; end if;
  if not (public.can_read_work(target_work) or public.can_manage_collaboration(target_work)) then raise exception 'CONTRIBUTIONS_CLOSED' using errcode='42501'; end if;
  if not exists(select 1 from public.works w where w.id=target_work and w.deleted_at is null and (w.allow_contributions or w.creator_id=uid)) then raise exception 'CONTRIBUTIONS_CLOSED' using errcode='42501'; end if;
  if contribution_kind='CHAPTER_EDIT' and not exists(select 1 from public.chapters c where c.id=target_chapter and c.work_id=target_work and (c.status='PUBLISHED' or public.can_manage_collaboration(target_work))) then raise exception 'CHAPTER_NOT_FOUND'; end if;
  if contribution_kind='NEW_CHAPTER' then target_chapter:=null; end if;
  insert into public.work_contributions(work_id,chapter_id,contributor_id,contribution_type,title,proposed_chapter_title,proposed_content,note)
  values(target_work,target_chapter,uid,contribution_kind,left(btrim(contribution_title),220),nullif(left(btrim(coalesce(proposed_chapter_title_input,'')),300),''),proposed_content_input,nullif(btrim(coalesce(contribution_note,'')),'')) returning id into cid;
  insert into public.notifications(user_id,type,actor_user_id,work_id,payload)
  select w.creator_id,'CONTRIBUTION_OPENED',uid,target_work,jsonb_build_object('contribution_id',cid,'title',contribution_title)
  from public.works w where w.id=target_work and w.creator_id<>uid;
  return cid;
end;$$;

create or replace function public.merge_work_contribution(target_contribution uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare c public.work_contributions%rowtype; new_chapter uuid; next_number int; begin
  select * into c from public.work_contributions where id=target_contribution for update;
  if c.id is null then raise exception 'CONTRIBUTION_NOT_FOUND' using errcode='P0002'; end if;
  perform 1 from public.works w where w.id=c.work_id and w.creator_id=auth.uid() and w.deleted_at is null for update;
  if not found then raise exception 'OWNER_ONLY' using errcode='42501'; end if;
  if c.status not in ('OPEN','CHANGES_REQUESTED') then raise exception 'CONTRIBUTION_CLOSED'; end if;
  if c.contribution_type='CHAPTER_EDIT' then
    update public.chapters set title=coalesce(c.proposed_chapter_title,title),content=c.proposed_content,updated_at=now() where id=c.chapter_id and work_id=c.work_id returning id into new_chapter;
    if new_chapter is null then raise exception 'CHAPTER_NOT_FOUND' using errcode='P0002';end if;
  else
    select coalesce(max(chapter_number),0)+1 into next_number from public.chapters where work_id=c.work_id;
    insert into public.chapters(work_id,chapter_number,title,content,status,published_at)
    values(c.work_id,next_number,c.proposed_chapter_title,c.proposed_content,'PUBLISHED',now()) returning id into new_chapter;
  end if;
  update public.work_contributions set status='ACCEPTED',merged_at=now(),merged_by=auth.uid() where id=c.id;
  insert into public.notifications(user_id,type,actor_user_id,work_id,payload)
  values(c.contributor_id,'CONTRIBUTION_MERGED',auth.uid(),c.work_id,jsonb_build_object('contribution_id',c.id,'chapter_id',new_chapter));
  return new_chapter;
end;$$;

revoke execute on function public.get_collaboration_hub(uuid),public.submit_work_contribution(uuid,text,text,text,text,uuid,text),public.merge_work_contribution(uuid) from public,anon;
grant execute on function public.get_collaboration_hub(uuid),public.submit_work_contribution(uuid,text,text,text,text,uuid,text),public.merge_work_contribution(uuid) to authenticated;
