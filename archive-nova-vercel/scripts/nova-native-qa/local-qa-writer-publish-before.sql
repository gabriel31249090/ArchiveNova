begin;
do $$
declare a uuid:=gen_random_uuid();d jsonb;did uuid;cid uuid;wid uuid;s jsonb;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-writer-before@example.invalid','{"username":"qa_writer_before"}');
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 d:=public.create_writer_draft('QA writer old','First','<p>Old draft content</p>','{}'::jsonb,3);
 did:=(d->>'id')::uuid;select id into cid from public.draft_chapters where draft_id=did;
 s:=public.save_writer_draft(did,cid,'QA writer old','First','<p>Changed with missing revisions</p>','{}'::jsonb,4,null,null);
 if not (s->>'ok')::boolean then raise exception 'legacy null revision bypass not reproduced';end if;
 perform public.writer_update_chapter_meta(cid,'READY','','',null,now()+interval '1 day');
 wid:=public.publish_writer_draft(did,'QA scheduled old','','GENERAL','ONGOING',array['QA Fandom'],array[]::text[],null,'pt-BR',true);
 if not exists(select 1 from public.chapters where work_id=wid and chapter_number=1 and status='PUBLISHED') then raise exception 'first schedule ignored defect not reproduced';end if;
 reset role;
end $$;
rollback;
