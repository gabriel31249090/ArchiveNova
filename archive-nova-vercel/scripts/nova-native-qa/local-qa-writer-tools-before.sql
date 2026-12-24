begin;
do $$
declare a uuid:=gen_random_uuid();d jsonb;did uuid;cid uuid;preview jsonb;v uuid;
begin
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-writer-tools-before@example.invalid','{"username":"qa_writer_tools_before"}');
 perform set_config('request.jwt.claim.sub',a::text,true);
 set local role authenticated;
 d:=public.create_writer_draft('QA tools','First','<p>Fictional plain text</p>','{}'::jsonb,3);did:=(d->>'id')::uuid;
 select id into cid from public.draft_chapters where draft_id=did;
 preview:=public.writer_replace_draft(did,'%','QA',false);
 if (preview->>'chapters')::int<>1 or (preview->>'replacements')::int<>0 then raise exception 'Legacy wildcard false match not reproduced';end if;
 reset role;
end $$;
rollback;
