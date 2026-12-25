begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();c uuid:=gen_random_uuid();d uuid:=gen_random_uuid();
 visible uuid:=gen_random_uuid();hidden uuid:=gen_random_uuid();ch uuid:=gen_random_uuid();ch_hidden uuid:=gen_random_uuid();
 comment_visible uuid:=gen_random_uuid();comment_hidden uuid:=gen_random_uuid();parent_private uuid:=gen_random_uuid();reply_private uuid:=gen_random_uuid();
 nb uuid:=gen_random_uuid();ns uuid:=gen_random_uuid();nr uuid:=gen_random_uuid();nh uuid:=gen_random_uuid();ok_id uuid:=gen_random_uuid();mod_id uuid:=gen_random_uuid();r jsonb;
begin
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'newnotice-a@example.invalid','{"username":"newnotice_a"}'),(b,'newnotice-b@example.invalid','{"username":"newnotice_b"}'),
 (c,'newnotice-c@example.invalid','{"username":"newnotice_c"}'),(d,'newnotice-d@example.invalid','{"username":"newnotice_d"}');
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
 if r->>'unread_count'<>'2' then raise exception 'filtered count mismatch %',r;end if;
 if exists(select 1 from jsonb_array_elements(r->'items') x where x->>'id' in (nb::text,ns::text,nr::text,nh::text)) then raise exception 'hidden alerts disclosed';end if;
 if not exists(select 1 from jsonb_array_elements(r->'items') x where x->>'id'=ok_id::text and x->>'actor_username'='newnotice_d') then raise exception 'legitimate comment hidden';end if;
 if not exists(select 1 from jsonb_array_elements(r->'items') x where x->>'id'=mod_id::text) then raise exception 'moderation alert lost';end if;
 if (select count(*) from public.notifications where id in(nb,ns,nr,nh))<>0 then raise exception 'direct social metadata disclosed';end if;
 if (select count(*) from public.notifications where id in(ok_id,mod_id))<>2 then raise exception 'legitimate direct row missing';end if;
 perform public.mark_notification_read(nr);
 perform public.mark_all_notifications_read();
 r:=public.notifications_feed(100,true);if r->>'unread_count'<>'0' or jsonb_array_length(r->'items')<>0 then raise exception 'unread count mismatch';end if;
 reset role;
 if (select count(*) from public.notifications where id in(nb,ns,nr,nh) and read_at is null)<>4 then raise exception 'hidden alerts mutated';end if;
 if (select count(*) from public.notifications where id in(ok_id,mod_id) and read_at is not null)<>2 then raise exception 'visible mark all failed';end if;
 delete from public.user_blocks where blocker_id=a and blocked_id=b;
 update public.profiles set status='ACTIVE' where id=c;
 update public.works set visibility='PUBLIC' where id=hidden;
 update public.comments set status='VISIBLE' where id=comment_hidden;
 set local role authenticated;
 r:=public.notifications_feed(100,true);
 if r->>'unread_count'<>'4' or jsonb_array_length(r->'items')<>4 then raise exception 'legitimate history not restored';end if;
 reset role;
 -- A second direction of blocking must disable past social alerts again.
 insert into public.user_blocks(blocker_id,blocked_id) values(d,a);
 set local role authenticated;
 r:=public.notifications_feed(100,false);if exists(select 1 from jsonb_array_elements(r->'items') x where x->>'id' in (nr::text,nh::text,ok_id::text)) then raise exception 'reverse block leak';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',b::text,true);set local role authenticated;
 if exists(select 1 from public.notifications where user_id=a) then raise exception 'another account read direct notifications';end if;
 r:=public.notifications_feed(100,false);if exists(select 1 from jsonb_array_elements(r->'items') x where x->>'id' in (nb::text,ns::text,nr::text,nh::text,ok_id::text,mod_id::text)) then raise exception 'another account read feed';end if;
 perform public.mark_notification_read(nb);
 reset role;
 if (select read_at from public.notifications where id=nb) is not null then raise exception 'other account marked hidden alert';end if;
 if has_function_privilege('anon','public.notifications_feed(integer,boolean)','EXECUTE') or has_function_privilege('anon','public.mark_all_notifications_read()','EXECUTE') then raise exception 'anonymous notification RPC grant';end if;
end $$;
rollback;
