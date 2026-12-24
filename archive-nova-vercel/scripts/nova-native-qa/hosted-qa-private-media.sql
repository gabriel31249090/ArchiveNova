-- QA only. No storage object creation/deletion: tests the visibility predicate and reference trigger.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); public_id uuid:=gen_random_uuid(); private_id uuid:=gen_random_uuid(); pubkey text:=a::text||'/'||gen_random_uuid()::text||'.png'; privatekey text:=a::text||'/'||gen_random_uuid()::text||'.gif';
begin
 if exists(select 1 from auth.users) then raise exception 'QA_ONLY_EMPTY_DATABASE_REQUIRED'; end if;
 if not exists(select 1 from storage.buckets where id='post-media-private' and not public) then raise exception 'bucket public or missing'; end if;
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-media-a@example.invalid','{"username":"qa_media_a"}'),(b,'qa-media-b@example.invalid','{"username":"qa_media_b"}'),(c,'qa-media-c@example.invalid','{"username":"qa_media_c"}');
 insert into public.community_posts(id,author_id,body,image_urls,visibility) values(public_id,a,'Public fixture',array['/api/post-media/'||pubkey],'PUBLIC'),(private_id,a,'Followers fixture',array['/api/post-media/'||privatekey],'FOLLOWERS');
 if not public.can_read_private_post_media(pubkey) then raise exception 'anonymous public media denied'; end if;
 if public.can_read_private_post_media(privatekey) then raise exception 'anonymous followers media exposed'; end if;
 if public.can_read_private_post_media(a::text||'/'||gen_random_uuid()::text||'.png') then raise exception 'unreferenced media exposed'; end if;
 if public.can_read_private_post_media(a::text||'/../foo.png') then raise exception 'invalid media key accepted'; end if;
 begin insert into public.community_posts(author_id,body,image_urls,visibility) values(b,'Forged ref',array['/api/post-media/'||privatekey],'PUBLIC');raise exception 'cross-owner ref accepted'; exception when insufficient_privilege then null;end;
 insert into public.user_subscriptions(subscriber_id,author_id) values(b,a);
 perform set_config('request.jwt.claim.sub',b::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',b)::text,true);
 if not public.can_read_private_post_media(privatekey) then raise exception 'follower denied'; end if;
 perform set_config('request.jwt.claim.sub',c::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',c)::text,true);
 if public.can_read_private_post_media(privatekey) then raise exception 'nonfollower exposed'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',a)::text,true);
 if not public.can_read_private_post_media(privatekey) then raise exception 'owner denied'; end if;
 insert into public.user_blocks(blocker_id,blocked_id) values(a,b);
 perform set_config('request.jwt.claim.sub',b::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',b)::text,true);
 if public.can_read_private_post_media(privatekey) or public.can_read_private_post_media(pubkey) then raise exception 'blocked follower still reads media'; end if;
 perform set_config('request.jwt.claim.sub',a::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',a)::text,true);
 update public.community_posts set deleted_at=now() where id=private_id;
 if public.can_read_private_post_media(privatekey) then raise exception 'deleted post still authorizes reference'; end if;
end $$;
rollback;
