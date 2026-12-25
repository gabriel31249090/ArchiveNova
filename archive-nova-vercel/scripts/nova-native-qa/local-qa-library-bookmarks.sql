-- Local fixture only. Two fictional readers, one fictional author.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid(); ch uuid:=gen_random_uuid(); payload jsonb;
begin
 insert into auth.users(id,email,raw_user_meta_data) values
 (a,'qa-shelf-author@example.invalid','{"username":"qa_shelf_author"}'),
 (b,'qa-shelf-reader@example.invalid','{"username":"qa_shelf_reader"}'),
 (c,'qa-shelf-other@example.invalid','{"username":"qa_shelf_other"}');
 insert into public.works(id,creator_id,title,rating,visibility,status) values
 (w,a,'QA bookmark only','GENERAL','PUBLIC','ONGOING'),
 (w2,a,'QA bookmark and state','GENERAL','PUBLIC','ONGOING');
 insert into public.chapters(id,work_id,chapter_number,title,content,status,published_at)
 values(ch,w,1,'First','Fictional fixture','PUBLISHED',now());
 perform set_config('request.jwt.claim.sub',b::text,true);
 set local role authenticated;
 perform public.toggle_bookmark(w);
 perform public.toggle_bookmark(w2);
 perform public.set_library_state(w2,'FAVORITE');
 payload:=public.my_library();
 if jsonb_array_length(payload->'bookmarks')<>2 then raise exception 'saved works missing';end if;
 if jsonb_array_length(payload->'entries')<>1 or payload->'entries'->0->>'library_state'<>'FAVORITE' then raise exception 'explicit state lost';end if;
 if not exists(select 1 from jsonb_array_elements(payload->'bookmarks') x where x->>'id'=w::text and (x->>'bookmarked')::boolean) then raise exception 'bookmark-only absent';end if;
 perform public.record_history(w,ch);
 perform public.save_reading_progress(w,ch,34,10);
 payload:=public.my_library();
 if not exists(select 1 from jsonb_array_elements(payload->'bookmarks') x where x->>'id'=w::text and x->>'last_chapter_id'=ch::text and (x->>'progress')::numeric=34) then raise exception 'saved progress missing';end if;
 delete from public.bookmarks where user_id=b and work_id=w2;
 payload:=public.my_library();
 if jsonb_array_length(payload->'bookmarks')<>1 or jsonb_array_length(payload->'entries')<>1 or payload->'entries'->0->>'library_state'<>'FAVORITE' then raise exception 'removing bookmark changed state';end if;
 perform public.remove_from_library(w2);
 payload:=public.my_library();
 if jsonb_array_length(payload->'entries')<>0 or jsonb_array_length(payload->'bookmarks')<>1 then raise exception 'removing list entry changed other saved work';end if;
 reset role;
 perform set_config('request.jwt.claim.sub',c::text,true);
 set local role authenticated;
 payload:=public.my_library();
 if jsonb_array_length(payload->'bookmarks')<>0 or jsonb_array_length(payload->'entries')<>0 then raise exception 'other reader shelf not empty';end if;
 reset role;
end $$;
rollback;
