begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); m uuid:=gen_random_uuid();
 w uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid(); ch2 uuid:=gen_random_uuid(); draft uuid:=gen_random_uuid();
 p uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid(); pa uuid:=gen_random_uuid(); ph uuid:=gen_random_uuid();
 ca uuid:=gen_random_uuid(); cb uuid:=gen_random_uuid(); hidden uuid:=gen_random_uuid(); reply uuid; postreply uuid; i int;
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_QA_REQUIRED';end if;
 perform set_config('request.jwt.claim.sub','',true);
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'qa-comment-a@example.invalid','{"username":"qa_comment_a"}'),
 (b,'qa-comment-b@example.invalid','{"username":"qa_comment_b"}'),
 (m,'qa-comment-m@example.invalid','{"username":"qa_comment_m"}');
 update public.profiles set role='MODERATOR' where id=m;
 insert into public.works(id,creator_id,title,rating,visibility,status) values(w,a,'QA comment work','GENERAL','PUBLIC','ONGOING');
 insert into public.chapters(id,work_id,chapter_number,title,content,status,published_at) values
 (ch,w,1,'QA','Fictional','PUBLISHED',now()),(ch2,w,2,'QA','Fictional','PUBLISHED',now()),(draft,w,3,'QA','Fictional','DRAFT',null);
 insert into public.comments(id,chapter_id,user_id,body,status) values
 (ca,ch,a,'QA parent A','VISIBLE'),(cb,ch2,a,'QA parent B','VISIBLE'),(hidden,ch,a,'QA hidden parent','HIDDEN');
 insert into public.community_posts(id,author_id,body,visibility) values(p,a,'QA first post','PUBLIC'),(p2,a,'QA second post','PUBLIC');
 insert into public.post_comments(id,post_id,user_id,body,status) values(pa,p,a,'QA post parent','VISIBLE'),(ph,p,a,'QA post hidden','HIDDEN');
 -- Foreign keys also prevent trusted cross-scope rows.
 begin insert into public.comments(chapter_id,user_id,parent_id,body) values(ch,a,cb,'QA wrong parent');raise exception 'cross chapter';exception when foreign_key_violation then null;end;
 begin insert into public.post_comments(post_id,user_id,parent_id,body) values(p2,a,pa,'QA wrong post');raise exception 'cross post';exception when foreign_key_violation then null;end;
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 insert into public.comments(chapter_id,user_id,parent_id,body) values(ch,b,ca,'QA genuine reader reply') returning id into reply;
 insert into public.post_comments(post_id,user_id,parent_id,body) values(p,b,pa,'QA genuine post reply') returning id into postreply;
 begin insert into public.comments(chapter_id,user_id,parent_id,body) values(ch,b,cb,'QA wrong thread');raise exception 'cross thread';exception when no_data_found then null;end;
 begin insert into public.comments(chapter_id,user_id,parent_id,body) values(ch,b,hidden,'QA hidden reply');raise exception 'hidden reply';exception when no_data_found then null;end;
 begin insert into public.post_comments(post_id,user_id,parent_id,body) values(p2,b,pa,'QA wrong post reply');raise exception 'cross post';exception when no_data_found then null;end;
 begin insert into public.post_comments(post_id,user_id,parent_id,body) values(p,b,ph,'QA hidden post reply');raise exception 'hidden post reply';exception when no_data_found then null;end;
 begin insert into public.comments(chapter_id,user_id,body,status) values(ch,b,'QA status spoof','HIDDEN');raise exception 'status insert';exception when insufficient_privilege then null;end;
 begin insert into public.comments(chapter_id,user_id,body) values(ch,a,'QA author spoof');raise exception 'author spoof';exception when insufficient_privilege then null;end;
 begin insert into public.comments(chapter_id,user_id,body) values(draft,b,'QA draft reply');raise exception 'draft reply';exception when no_data_found or insufficient_privilege then null;end;
 begin insert into public.post_comments(post_id,user_id,body) values(p,b,'   ');raise exception 'blank comment';exception when invalid_parameter_value then null;end;
 begin update public.comments set chapter_id=ch2 where id=reply;raise exception 'comment moved';exception when insufficient_privilege then null;end;
 begin update public.comments set status='HIDDEN' where id=reply;raise exception 'comment status changed';exception when insufficient_privilege then null;end;
 begin update public.post_comments set parent_id=ph where id=postreply;raise exception 'post parent changed';exception when insufficient_privilege then null;end;
 begin update public.post_comments set created_at=now()-interval '1 year' where id=postreply;raise exception 'post timestamp changed';exception when insufficient_privilege then null;end;
 update public.comments set body='QA edited reader reply' where id=reply;
 if not found then raise exception 'own edit failed';end if;
 update public.post_comments set body='QA edited post reply' where id=postreply;
 if not found then raise exception 'own post edit failed';end if;
 update public.comments set body='QA other edit' where id=ca;
 if found then raise exception 'other author edited';end if;
 reset role;
 -- Original owner reply RPC and audited staff moderation remain functional.
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 perform public.creator_reply_comment(reply,'QA original author reply');
 reset role;
 perform set_config('request.jwt.claim.sub',m::text,true);
 set local role authenticated;
 perform public.moderate_comment(reply,true);
 reset role;
 if (select status from public.comments where id=reply)<>'HIDDEN' then raise exception 'moderation failed';end if;
 if not exists(select 1 from public.audit_log where entity_id=reply and action='COMMENT_HIDDEN') then raise exception 'audit missing';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 update public.comments set body='QA hidden overwrite' where id=reply;
 if found then raise exception 'hidden comment edit';end if;
 reset role;
 if (select body from public.comments where id=ca)<>'QA parent A' then raise exception 'parent altered';end if;
 if (select count(*) from public.rate_limit_events where actor_id=b and bucket='WORK_COMMENT')<>2 then raise exception 'edits not counted';end if;
 if (select count(*) from public.rate_limit_events where actor_id=b and bucket='POST_COMMENT')<>2 then raise exception 'post edits not counted';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 for i in 1..8 loop update public.post_comments set body='QA counted edit '||i where id=postreply;end loop;
 begin update public.post_comments set body='QA extra edit' where id=postreply;raise exception 'edit rate bypass';exception when raise_exception then if SQLERRM<>'RATE_LIMITED' then raise;end if;end;
 reset role;
 if (select body from public.post_comments where id=postreply)<>'QA counted edit 8' then raise exception 'rate-limited edit persisted';end if;
 update public.community_posts set comments_enabled=false where id=p;
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 begin insert into public.post_comments(post_id,user_id,body) values(p,b,'QA closed post');raise exception 'closed post';exception when no_data_found or insufficient_privilege then null;end;
 reset role;
 update public.profiles set status='SUSPENDED' where id=b;
 set local role authenticated;
 begin insert into public.comments(chapter_id,user_id,body) values(ch,b,'QA suspended');raise exception 'suspended comment';exception when insufficient_privilege then null;end;
 reset role;
 if has_column_privilege('authenticated','public.comments','status','update') then raise exception 'status privilege';end if;
 if has_column_privilege('authenticated','public.post_comments','id','insert') then raise exception 'id privilege';end if;
end $$;
rollback;
