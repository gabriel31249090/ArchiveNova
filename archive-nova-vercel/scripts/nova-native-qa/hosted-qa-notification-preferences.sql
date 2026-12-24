-- QA only; synthetic accounts and preferences are rolled back.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); n int;
begin
 if exists(select 1 from auth.users) then raise exception 'QA_ONLY_EMPTY_DATABASE_REQUIRED'; end if;
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-notif-a@example.invalid','{"username":"qa_notif_a"}'),(b,'qa-notif-b@example.invalid','{"username":"qa_notif_b"}');
 insert into public.user_subscriptions(subscriber_id,author_id) values(b,a);
 if not exists(select 1 from public.user_subscriptions where subscriber_id=b and author_id=a) then raise exception 'follow rolled back'; end if;
 if not exists(select 1 from public.notifications where user_id=a and type='NEW_FOLLOWER') then raise exception 'default follow notification missing'; end if;
 insert into public.notification_preferences(user_id,kudos,comments,replies,follows,chapters,collaborations,moderation) values(a,false,true,true,false,false,false,false);
 select count(*) into n from public.notifications where user_id=a;
 insert into public.notifications(user_id,type,actor_user_id) values(a,'KUDOS',b),(a,'NEW_FOLLOWER',b),(a,'NEW_CHAPTER',b),(a,'BETA_READER_INVITE',b),(a,'DRAFT_COLLAB_INVITE',b),(a,'REPORT_RESULT',b);
 if (select count(*) from public.notifications where user_id=a)<>n then raise exception 'disabled category delivered'; end if;
 insert into public.notifications(user_id,type,actor_user_id) values(a,'COMMENT',b),(a,'COMMENT_REPLY',b);
 if (select count(*) from public.notifications where user_id=a)<>n+2 then raise exception 'enabled categories lost'; end if;
 update public.notification_preferences set chapters=true,collaborations=true where user_id=a;
 insert into public.notifications(user_id,type,actor_user_id) values(a,'NEW_CHAPTER',b),(a,'BETA_READER_INVITE',b);
 if (select count(*) from public.notifications where user_id=a)<>n+4 then raise exception 'updated preferences lost'; end if;
 insert into public.notifications(user_id,type,actor_user_id) values(b,'NEW_CHAPTER',a);
 if not exists(select 1 from public.notifications where user_id=b and type='NEW_CHAPTER') then raise exception 'default no preference blocked'; end if;
end $$;
rollback;
