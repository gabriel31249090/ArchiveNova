-- New uploads can use a private bucket. Legacy public URLs are untouched until a reviewed migration.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('post-media-private','post-media-private',false,10485760,array['image/jpeg','image/png','image/webp','image/gif']);

create function public.can_read_private_post_media(object_name text)
returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select object_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif)$'
   and exists(select 1 from public.community_posts p
    where p.author_id::text=split_part(object_name,'/',1)
     and p.image_urls @> array['/api/post-media/'||object_name]
     and public.can_read_post(p.id));
$$;
revoke all on function public.can_read_private_post_media(text) from public,anon,authenticated,service_role;
grant execute on function public.can_read_private_post_media(text) to anon,authenticated;

create policy "Private post media upload in own folder" on storage.objects for insert to authenticated
 with check(bucket_id='post-media-private' and (storage.foldername(name))[1]=auth.uid()::text
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif)$'
  and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE'));
create policy "Private post media read if post visible or owner" on storage.objects for select to anon,authenticated
 using(bucket_id='post-media-private' and ((storage.foldername(name))[1]=auth.uid()::text or public.can_read_private_post_media(name)));
create policy "Private post media delete own object" on storage.objects for delete to authenticated
 using(bucket_id='post-media-private' and (storage.foldername(name))[1]=auth.uid()::text);
-- No UPDATE: a fresh object is required for replacement, preventing mutation of an existing image URL.

create function public.validate_private_post_media_refs()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare image text;
begin
 foreach image in array coalesce(new.image_urls,array[]::text[]) loop
  if image like '/api/post-media/%' and (image !~ '^/api/post-media/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|gif)$'
     or split_part(image,'/',4)<>new.author_id::text) then
   raise exception 'INVALID_PRIVATE_IMAGE' using errcode='42501';
  end if;
 end loop;
 return new;
end; $$;
revoke all on function public.validate_private_post_media_refs() from public,anon,authenticated,service_role;
create trigger nova_validate_private_post_media_refs before insert or update of author_id,image_urls on public.community_posts for each row execute function public.validate_private_post_media_refs();
create index nova_community_post_images_gin on public.community_posts using gin(image_urls);
