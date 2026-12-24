begin;
do $$
declare a uuid:=gen_random_uuid();p uuid;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-post-before@example.invalid','{"username":"qa_post_before"}');
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 p:=public.create_community_post('QA duplicate poll',array[]::text[],'PUBLIC','QA?',array['Same',' same ']);
 update public.community_posts set likes_count=9999 where id=p;
 if not found then raise exception 'legacy owner counter spoof not reproduced';end if;
 begin
  perform public.create_community_post('QA duplicate poll',array[]::text[],'PUBLIC','QA?',array['Same',' same ']);
  raise exception 'legacy false retry rejection not reproduced';
 exception when raise_exception then if SQLERRM<>'DUPLICATE_SPAM' then raise;end if;end;
 if public.create_community_post('QA media',array['https://example.invalid/tracker.png'],'FOLLOWERS',null,array[]::text[]) is null then raise exception 'legacy external media not reproduced';end if;
 reset role;
end $$;
rollback;
