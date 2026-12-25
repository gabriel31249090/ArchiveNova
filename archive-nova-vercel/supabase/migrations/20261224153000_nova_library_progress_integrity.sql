-- Preserve saved rows and private notes, but do not expose inaccessible work
-- metadata or stale chapter identifiers through the library/progress RPCs.
drop policy history_self_all on public.reading_history;
create policy history_self_read on public.reading_history for select to authenticated
 using(user_id=(select auth.uid()) and public.can_read_work(work_id)
 and (chapter_id is null or exists(select 1 from public.chapters c
    where c.id=chapter_id and c.work_id=reading_history.work_id and c.status='PUBLISHED')));
revoke insert,update,delete on public.reading_history from public,anon,authenticated;

drop policy library_entries_owner_all on public.library_entries;
create policy library_entries_owner_read on public.library_entries for select to authenticated
 using(user_id=(select auth.uid()) and public.can_read_work(work_id));
create policy library_entries_owner_insert on public.library_entries for insert to authenticated
 with check(user_id=(select auth.uid()) and public.can_read_work(work_id));
create policy library_entries_owner_update on public.library_entries for update to authenticated
 using(user_id=(select auth.uid()) and public.can_read_work(work_id))
 with check(user_id=(select auth.uid()) and public.can_read_work(work_id));
create policy library_entries_owner_delete on public.library_entries for delete to authenticated
 using(user_id=(select auth.uid()));

-- This is a read-only function over tables and the already invoker-safe card
-- view; execute as the reader rather than bypassing visibility policies.
alter function public.my_library() security invoker;

create or replace function public.get_reading_progress(target_work uuid)
returns jsonb language sql stable security invoker
set search_path=pg_catalog,public,pg_temp
as $$
 select coalesce((select jsonb_build_object('chapter_id',h.chapter_id,'progress',h.progress_percent,
  'scroll_offset',h.scroll_offset,'completed',h.completed,'last_read_at',h.last_read_at)
  from public.reading_history h where h.user_id=auth.uid() and h.work_id=target_work),'{}'::jsonb);
$$;

create or replace function public.record_history(target_work uuid,target_chapter uuid default null)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or not exists(select 1 from public.profiles where id=uid and status='ACTIVE') then return;end if;
 if not public.can_read_work(target_work) then return;end if;
 if target_chapter is not null and not exists(select 1 from public.chapters c where c.id=target_chapter
   and c.work_id=target_work and c.status='PUBLISHED') then return;end if;
 insert into public.reading_history(user_id,work_id,chapter_id,last_read_at)
 values(uid,target_work,target_chapter,now())
 on conflict(user_id,work_id) do update set
 chapter_id=excluded.chapter_id,last_read_at=excluded.last_read_at,
 progress_percent=case when reading_history.chapter_id is distinct from excluded.chapter_id then 0 else reading_history.progress_percent end,
 scroll_offset=case when reading_history.chapter_id is distinct from excluded.chapter_id then 0 else reading_history.scroll_offset end,
 completed=case when reading_history.chapter_id is distinct from excluded.chapter_id then false else reading_history.completed end;
end $$;

create or replace function public.save_reading_progress(target_work uuid,target_chapter uuid,progress numeric default 0,scroll_y integer default 0)
returns void language plpgsql security definer set search_path=pg_catalog,public,pg_temp
as $$
declare uid uuid:=auth.uid(); pct numeric(5,2); last_chapter boolean:=false; finished boolean:=false; ch_number int;
begin
 if uid is null or not exists(select 1 from public.profiles where id=uid and status='ACTIVE') then return;end if;
 if not public.can_read_work(target_work) then return;end if;
 if progress::text in ('NaN','Infinity','-Infinity') then return;end if;
 pct:=greatest(0,least(coalesce(progress,0),100));
 if target_chapter is not null then
   select c.chapter_number into ch_number from public.chapters c where c.id=target_chapter and c.work_id=target_work and c.status='PUBLISHED';
   if not found then return;end if;
   select not exists(select 1 from public.chapters c where c.work_id=target_work and c.status='PUBLISHED' and c.chapter_number>ch_number) into last_chapter;
 end if;
 -- A reader reaching the end of chapter one has not finished the entire book.
 -- Automatic completion is only for a completed work, at its final published chapter.
 finished:=pct>=98 and last_chapter and exists(select 1 from public.works where id=target_work and status='COMPLETE');
 insert into public.reading_history(user_id,work_id,chapter_id,progress_percent,scroll_offset,completed,last_read_at)
 values(uid,target_work,target_chapter,pct,greatest(coalesce(scroll_y,0),0),finished,now())
 on conflict(user_id,work_id) do update set chapter_id=excluded.chapter_id,
 progress_percent=excluded.progress_percent,scroll_offset=excluded.scroll_offset,completed=excluded.completed,last_read_at=excluded.last_read_at;
 update public.library_entries set state=case
   when state='FAVORITE' then state
   when finished then 'COMPLETED'
   when pct>1 and state='TO_READ' then 'READING' else state end,updated_at=now()
 where user_id=uid and work_id=target_work;
end $$;
revoke execute on function public.record_history(uuid,uuid),public.save_reading_progress(uuid,uuid,numeric,integer),public.get_reading_progress(uuid),public.my_library() from public,anon;
grant execute on function public.record_history(uuid,uuid),public.save_reading_progress(uuid,uuid,numeric,integer),public.get_reading_progress(uuid),public.my_library() to authenticated;
