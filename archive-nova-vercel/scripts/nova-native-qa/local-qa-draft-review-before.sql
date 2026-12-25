-- Only in the disposable local native test fixture before the new migration.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); d1 uuid:=gen_random_uuid(); d2 uuid:=gen_random_uuid(); ch1 uuid:=gen_random_uuid(); ch2 uuid:=gen_random_uuid(); cm uuid:=gen_random_uuid();
begin
 if exists(select 1 from auth.users) then raise exception 'EMPTY_LOCAL_FIXTURE_REQUIRED';end if;
 insert into auth.users(id,email,raw_user_meta_data) values(a,'qa-previous-draft-a@example.invalid','{"username":"qa_previous_draft_a"}'),(b,'qa-previous-draft-b@example.invalid','{"username":"qa_previous_draft_b"}');
 insert into public.drafts(id,user_id,title) values(d1,a,'QA first'),(d2,a,'QA second');
 insert into public.draft_chapters(id,draft_id,position) values(ch1,d1,1),(ch2,d2,1);
 insert into public.draft_collaborators(draft_id,user_id,invited_by,role,status) values(d1,b,a,'BETA_READER','ACCEPTED');
 insert into public.draft_inline_comments(id,draft_id,chapter_id,author_id,body) values(cm,d1,ch1,a,'Original QA comment');
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b)::text,true);
 set local role authenticated;
 update public.draft_inline_comments set body='Changed QA comment',author_id=b where id=cm;
 if not exists(select 1 from public.draft_inline_comments where id=cm and body='Changed QA comment' and author_id=b) then raise exception 'legacy tampering not reproduced';end if;
 insert into public.draft_inline_comments(draft_id,chapter_id,author_id,body) values(d1,ch2,a,'Impersonated QA comment');
 if not exists(select 1 from public.draft_inline_comments where draft_id=d1 and chapter_id=ch2 and author_id=a) then raise exception 'legacy mismatched insert not reproduced';end if;
 delete from public.draft_inline_comments where id=cm;
 if exists(select 1 from public.draft_inline_comments where id=cm) then raise exception 'legacy deletion not reproduced';end if;
 reset role;
end $$;
rollback;
