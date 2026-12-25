begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();c uuid:=gen_random_uuid();d uuid:=gen_random_uuid();
 visible uuid:=gen_random_uuid();hidden uuid:=gen_random_uuid();ch uuid:=gen_random_uuid();ch_hidden uuid:=gen_random_uuid();
 comment_visible uuid:=gen_random_uuid();comment_hidden uuid:=gen_random_uuid();parent_private uuid:=gen_random_uuid();reply_private uuid:=gen_random_uuid();
 nb uuid:=gen_random_uuid();ns uuid:=gen_random_uuid();nr uuid:=gen_random_uuid();nh uuid:=gen_random_uuid();ok_id uuid:=gen_random_uuid();mod_id uuid:=gen_random_uuid();r jsonb;
begin
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'oldnotice-a@example.invalid','{"username":"oldnotice_a"}'),(b,'oldnotice-b@example.invalid','{"username":"oldnotice_b"}'),
 (c,'oldnotice-c@example.invalid','{"username":"oldnotice_c"}'),(d,'oldnotice-d@example.invalid','{"username":"oldnotice_d"}');
 insert into public.works(id,creator_id,title,rating,status,visibility,published_at) values
 (visible,a,'QA Own public','GENERAL','ONGOING','PUBLIC',now()),(hidden,d,'QA Public before withdrawal','GENERAL','ONGOING','PUBLIC',now());
 insert into public.chapters(id,work_id,chapter_number,title,content,status,published_at) values
 (ch,visible,1,'QA chapter','QA','PUBLISHED',now()),(ch_hidden,hidden,1,'QA hidden','QA','PUBLISHED',now());
 insert into public.comments(id,chapter_id,user_id,body,status) values
 (comment_visible,ch,d,'QA reply','VISIBLE'),(comment_hidden,ch,d,'QA hidden reply','HIDDEN'),(parent_private,ch_hidden,a,'QA earlier comment','VISIBLE');
 insert into public.comments(id,chapter_id,user_id,parent_id,body,status) values(reply_private,ch_hidden,d,parent_private,'QA earlier reply','VISIBLE');
 update public.works set visibility='PRIVATE',title='QA Private renamed' where id=hidden;
 delete from public.notifications where user_id=a;
 insert into public.notifications(id,user_id,type,actor_user_id,work_id,comment_id,payload) values
 (nb,a,'NEW_FOLLOWER',b,null,null,'{}'),
 (ns,a,'KUDOS',c,visible,null,'{}'),
 (nr,a,'COMMENT_REPLY',d,hidden,reply_private,'{}'),
 (nh,a,'COMMENT',d,visible,comment_hidden,'{}'),
 (ok_id,a,'COMMENT',d,visible,comment_visible,'{}'),
 (mod_id,a,'MODERATION_RESULT',null,null,null,'{}');
 insert into public.user_blocks(blocker_id,blocked_id) values(a,b);
 update public.profiles set status='SUSPENDED' where id=c;
 perform set_config('request.jwt.claim.sub',a::text,true);set local role authenticated;
 r:=public.notifications_feed(100,false);
 if r->>'unread_count'<>'6' then raise exception 'legacy count mismatch %',r;end if;
 if not exists(select 1 from jsonb_array_elements(r->'items') x where x->>'id'=nr::text and x->>'work_title'='QA Private renamed') then raise exception 'legacy hidden work disclosure missing';end if;
 if (select count(*) from public.notifications where id in(nb,ns,nr,nh))<>4 then raise exception 'legacy direct social disclosure missing';end if;
 reset role;
end $$;
rollback;
