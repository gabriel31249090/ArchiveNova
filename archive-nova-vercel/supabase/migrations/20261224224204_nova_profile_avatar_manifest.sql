-- Bounded manifest for author cards: only authorized profile IDs and current
-- avatar asset IDs. No animation URLs, object paths, or hidden lock details.
create function public.nova_profile_avatar_manifest(target_ids uuid[])
returns table(owner_id uuid,asset_id uuid)
language plpgsql stable security definer
set search_path=pg_catalog,public,nova_profile_media,pg_temp
as $$
begin
 if target_ids is null or cardinality(target_ids)>40 then
  raise exception 'PROFILE_AVATAR_MANIFEST_LIMIT' using errcode='22023';
 end if;
 return query
 select i.id,p.asset_id
 from (select distinct unnest(target_ids) id) i
 left join public.profile_media_assets p on p.owner_id=i.id and p.kind='avatar'
 where i.id is not null and nova_profile_media.can_view(i.id,'avatar');
end;
$$;
revoke execute on function public.nova_profile_avatar_manifest(uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.nova_profile_avatar_manifest(uuid[]) to anon,authenticated;
