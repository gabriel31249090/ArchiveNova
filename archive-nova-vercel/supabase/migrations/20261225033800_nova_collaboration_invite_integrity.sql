-- Protect new invitation consent and prevent spam without revoking existing
-- explicitly accepted collaborators or deleting historical invitations.
create function nova_security.collaboration_pair_open(owner_id uuid,recipient_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog,public,pg_temp
as $$
 select owner_id is distinct from recipient_id
 and exists(select 1 from public.profiles p where p.id=owner_id and p.status='ACTIVE')
 and exists(select 1 from public.profiles p where p.id=recipient_id and p.status='ACTIVE')
 and not exists(select 1 from public.user_blocks b
  where (b.blocker_id=owner_id and b.blocked_id=recipient_id) or (b.blocker_id=recipient_id and b.blocked_id=owner_id))
$$;
revoke all on function nova_security.collaboration_pair_open(uuid,uuid) from public,anon,authenticated,service_role;

-- The supported UI already writes through RPCs. Keep owner's direct DELETE as
-- an explicit revocation option, but prevent bypassing invitation acceptance.
revoke insert,update on public.work_collaborators from public,anon,authenticated;

create or replace function public.invite_work_collaborator(target_work uuid,collaborator_username text,collaborator_role text default 'REVIEWER')
returns uuid language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare actor uuid:=auth.uid();recipient uuid; prior public.work_collaborators%rowtype;
 normalized text:=upper(coalesce(collaborator_role,'REVIEWER'));
begin
 if normalized not in ('EDITOR','REVIEWER') then raise exception 'INVALID_ROLE' using errcode='22023';end if;
 if actor is null or not exists(select 1 from public.works w join public.profiles p on p.id=w.creator_id
  where w.id=target_work and w.creator_id=actor and w.deleted_at is null and p.status='ACTIVE') then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select id into recipient from public.profiles where username=regexp_replace(btrim(coalesce(collaborator_username,'')),'^@','') and status='ACTIVE';
 if recipient is null or recipient=actor then raise exception 'PROFILE_NOT_FOUND' using errcode='P0002';end if;
 perform pg_advisory_xact_lock(hashtextextended(least(actor,recipient)::text||':'||greatest(actor,recipient)::text,202612245));
 if not nova_security.collaboration_pair_open(actor,recipient) then raise exception 'PROFILE_NOT_FOUND' using errcode='P0002';end if;
 select * into prior from public.work_collaborators where work_id=target_work and user_id=recipient for update;
 if found and prior.role=normalized and prior.status in ('PENDING','ACCEPTED') then return recipient;end if;
 perform public.consume_rate_limit(actor,'COLLAB_INVITE',20,3600,null);
 perform public.consume_rate_limit(actor,'COLLAB_INVITE_PAIR_'||recipient::text,6,3600,'work:'||target_work::text||':'||normalized);
 insert into public.work_collaborators(work_id,user_id,role,status,invited_by)
 values(target_work,recipient,normalized,'PENDING',actor)
 on conflict(work_id,user_id) do update set role=excluded.role,status='PENDING',invited_by=excluded.invited_by,created_at=now(),accepted_at=null;
 insert into public.notifications(user_id,type,actor_user_id,work_id,payload)
 values(recipient,'COLLAB_INVITE',actor,target_work,jsonb_build_object('role',normalized));
 return recipient;
end $$;

create or replace function public.invite_draft_collaborator(target_draft uuid,target_username text,target_role text)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare actor uuid:=auth.uid();recipient uuid;prior public.draft_collaborators%rowtype;
 normalized text:=upper(coalesce(target_role,'BETA_READER'));
begin
 if normalized not in ('COAUTHOR','BETA_READER') then raise exception 'INVALID_ROLE' using errcode='22023';end if;
 if actor is null or not exists(select 1 from public.drafts d join public.profiles p on p.id=d.user_id
  where d.id=target_draft and d.user_id=actor and p.status='ACTIVE') then raise exception 'NOT_OWNER' using errcode='42501';end if;
 select id into recipient from public.profiles where username=regexp_replace(btrim(coalesce(target_username,'')),'^@','') and status='ACTIVE';
 if recipient is null or recipient=actor then raise exception 'USER_NOT_FOUND' using errcode='P0002';end if;
 perform pg_advisory_xact_lock(hashtextextended(least(actor,recipient)::text||':'||greatest(actor,recipient)::text,202612245));
 if not nova_security.collaboration_pair_open(actor,recipient) then raise exception 'USER_NOT_FOUND' using errcode='P0002';end if;
 select * into prior from public.draft_collaborators where draft_id=target_draft and user_id=recipient for update;
 if found and prior.role=normalized and prior.status in ('PENDING','ACCEPTED') then return;end if;
 perform public.consume_rate_limit(actor,'COLLAB_INVITE',20,3600,null);
 perform public.consume_rate_limit(actor,'COLLAB_INVITE_PAIR_'||recipient::text,6,3600,'draft:'||target_draft::text||':'||normalized);
 insert into public.draft_collaborators(draft_id,user_id,invited_by,role,status)
 values(target_draft,recipient,actor,normalized,'PENDING')
 on conflict(draft_id,user_id) do update set role=excluded.role,status='PENDING',invited_by=excluded.invited_by,updated_at=now();
 insert into public.notifications(user_id,type,actor_user_id,payload)
 values(recipient,'DRAFT_COLLAB_INVITE',actor,jsonb_build_object('draft_id',target_draft,'role',normalized));
end $$;

create or replace function public.respond_work_invitation(target_work uuid,accept_invite boolean)
returns text language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare actor uuid:=auth.uid();owner_id uuid;prior text;desired text;
begin
 if accept_invite is null then raise exception 'INVALID_RESPONSE' using errcode='22023';end if;
 if actor is null or not exists(select 1 from public.profiles where id=actor and status='ACTIVE') then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 select creator_id into owner_id from public.works where id=target_work and deleted_at is null;
 if owner_id is null then raise exception 'INVITATION_NOT_FOUND' using errcode='P0002';end if;
 perform pg_advisory_xact_lock(hashtextextended(least(actor,owner_id)::text||':'||greatest(actor,owner_id)::text,202612245));
 select status into prior from public.work_collaborators where work_id=target_work and user_id=actor and invited_by=owner_id for update;
 desired:=case when accept_invite then 'ACCEPTED' else 'DECLINED' end;
 if prior=desired then return desired;end if;
 if prior is distinct from 'PENDING' or (accept_invite and not nova_security.collaboration_pair_open(owner_id,actor)) then
  raise exception 'INVITATION_NOT_FOUND' using errcode='P0002';end if;
 update public.work_collaborators set status=desired,accepted_at=case when accept_invite then now() else null end
 where work_id=target_work and user_id=actor and status='PENDING';
 return desired;
end $$;

create or replace function public.respond_draft_invite(target_draft uuid,accept_invite boolean)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare actor uuid:=auth.uid();owner_id uuid;prior text;desired text;
begin
 if accept_invite is null then raise exception 'INVALID_RESPONSE' using errcode='22023';end if;
 if actor is null or not exists(select 1 from public.profiles where id=actor and status='ACTIVE') then raise exception 'AUTH_REQUIRED' using errcode='42501';end if;
 select user_id into owner_id from public.drafts where id=target_draft;
 if owner_id is null then raise exception 'INVITE_NOT_FOUND' using errcode='P0002';end if;
 perform pg_advisory_xact_lock(hashtextextended(least(actor,owner_id)::text||':'||greatest(actor,owner_id)::text,202612245));
 select status into prior from public.draft_collaborators where draft_id=target_draft and user_id=actor and invited_by=owner_id for update;
 desired:=case when accept_invite then 'ACCEPTED' else 'DECLINED' end;
 if prior=desired then return;end if;
 if prior is distinct from 'PENDING' or (accept_invite and not nova_security.collaboration_pair_open(owner_id,actor)) then
  raise exception 'INVITE_NOT_FOUND' using errcode='P0002';end if;
 update public.draft_collaborators set status=desired,updated_at=now()
 where draft_id=target_draft and user_id=actor and status='PENDING';
end $$;

revoke all on function public.invite_work_collaborator(uuid,text,text),public.invite_draft_collaborator(uuid,text,text),public.respond_work_invitation(uuid,boolean),public.respond_draft_invite(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.invite_work_collaborator(uuid,text,text),public.invite_draft_collaborator(uuid,text,text),public.respond_work_invitation(uuid,boolean),public.respond_draft_invite(uuid,boolean) to authenticated;

-- An invite that has been declined retains its history, not the draft's
-- future title or update timestamp. Accepted relationships are unchanged.
create or replace function public.my_draft_collaborations()
returns jsonb language sql stable security definer set search_path=pg_catalog,public,pg_temp as $$
 select jsonb_build_object(
 'owned',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'updated_at',d.updated_at,
  'collaborators',(select count(*) from public.draft_collaborators dc where dc.draft_id=d.id and dc.status='ACCEPTED'))
  order by d.updated_at desc) from public.drafts d where d.user_id=auth.uid()),'[]'::jsonb),
 'shared',coalesce((select jsonb_agg(jsonb_build_object(
  'id',d.id,'title',case when dc.status='DECLINED' then 'Convite recusado' else d.title end,
  'updated_at',case when dc.status='DECLINED' then dc.updated_at else d.updated_at end,
  'role',dc.role,'status',dc.status,'owner_username',case when dc.status='DECLINED' then '' else p.username::text end,
  'owner_display_name',case when dc.status='DECLINED' then '' else coalesce(p.display_name,p.username::text) end)
  order by dc.updated_at desc)
  from public.draft_collaborators dc join public.drafts d on d.id=dc.draft_id join public.profiles p on p.id=d.user_id
  where dc.user_id=auth.uid() and (dc.status<>'PENDING' or nova_security.collaboration_pair_open(d.user_id,dc.user_id))), '[]'::jsonb))
$$;
revoke all on function public.my_draft_collaborations() from public,anon,authenticated,service_role;
grant execute on function public.my_draft_collaborations() to authenticated;

create or replace function public.get_collaboration_hub(target_work uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,pg_temp as $$
declare uid uuid:=auth.uid(); w public.works%rowtype; result jsonb; is_manager boolean; can_view boolean; has_invite boolean; begin
  select * into w from public.works where id=target_work and deleted_at is null;
  if w.id is null then raise exception 'WORK_NOT_FOUND' using errcode='P0002'; end if;
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  is_manager:=public.can_manage_collaboration(w.id);
  can_view:=public.can_read_work(w.id) or is_manager;
  has_invite:=exists(select 1 from public.work_collaborators c where c.work_id=w.id and c.user_id=uid and c.status='PENDING' and c.invited_by=w.creator_id and nova_security.collaboration_pair_open(w.creator_id,uid));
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


revoke all on function public.get_collaboration_hub(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_collaboration_hub(uuid) to authenticated;

-- Invitation alerts follow the same pending/accepted and block policy.
create or replace function nova_security.own_notification_visible(notice_type text,actor uuid,target_work uuid,target_comment uuid,notice_payload jsonb)
returns boolean language sql stable security definer
set search_path=pg_catalog,public,nova_security,auth,pg_temp
as $$
 select case
  when auth.uid() is null then false
  when notice_type='NEW_CHAPTER' then nova_security.own_chapter_notice_allowed(target_work,notice_payload->>'chapter_id')
  when notice_type='COLLAB_INVITE' then exists(
    select 1 from public.work_collaborators c join public.works w on w.id=c.work_id
    where c.work_id=target_work and c.user_id=auth.uid() and c.invited_by=actor and w.creator_id=actor
      and w.deleted_at is null and c.status in ('PENDING','ACCEPTED')
      and nova_security.collaboration_pair_open(actor,auth.uid()))
  when notice_type='DRAFT_COLLAB_INVITE' then exists(
    select 1 from public.draft_collaborators c join public.drafts d on d.id=c.draft_id
    where c.draft_id=case when notice_payload->>'draft_id'~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (notice_payload->>'draft_id')::uuid else null end
      and c.user_id=auth.uid() and c.invited_by=actor and d.user_id=actor
      and c.status in ('PENDING','ACCEPTED') and nova_security.collaboration_pair_open(actor,auth.uid()))
  when notice_type in ('KUDOS','COMMENT','COMMENT_REPLY','NEW_FOLLOWER') then
   exists(select 1 from public.profiles u where u.id=auth.uid() and u.status='ACTIVE')
   and exists(select 1 from public.profiles p where p.id=actor and p.status='ACTIVE')
   and nova_profile_media.can_see_identity(actor)
   and (notice_type='NEW_FOLLOWER' or exists(select 1 from nova_security.viewer_readable_work_ids d where d.id=target_work))
   and (notice_type not in ('COMMENT','COMMENT_REPLY') or exists(
     select 1 from public.comments c join public.chapters ch on ch.id=c.chapter_id
     where c.id=target_comment and c.user_id=actor and c.status='VISIBLE' and ch.work_id=target_work and ch.status='PUBLISHED'))
  else true
 end;
$$;
revoke all on function nova_security.own_notification_visible(text,uuid,uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function nova_security.own_notification_visible(text,uuid,uuid,uuid,jsonb) to authenticated;

