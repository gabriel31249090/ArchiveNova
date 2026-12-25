-- Include saved bookmarks in the existing reader library payload.
-- Keep explicit reading states untouched and preserve invoker/RLS restrictions.
create or replace function public.my_library()
returns jsonb
language sql
stable
security invoker
set search_path=pg_catalog,public,auth,pg_temp
as $$
  select jsonb_build_object(
    'entries',coalesce((
      select jsonb_agg(
        to_jsonb(wc)||jsonb_build_object(
          'library_state',le.state,
          'library_rating',le.rating,
          'library_note',le.private_note,
          'library_updated_at',le.updated_at,
          'last_chapter_id',rh.chapter_id,
          'progress',coalesce(rh.progress_percent,0),
          'last_read_at',rh.last_read_at
        )
        order by le.updated_at desc
      )
      from public.library_entries le
      join public.public_work_cards wc on wc.id=le.work_id
      left join public.reading_history rh
        on rh.user_id=le.user_id and rh.work_id=le.work_id
      where le.user_id=auth.uid()
    ),'[]'::jsonb),
    'bookmarks',coalesce((
      select jsonb_agg(
        to_jsonb(wc)||jsonb_build_object(
          'bookmarked',true,
          'last_chapter_id',rh.chapter_id,
          'progress',coalesce(rh.progress_percent,0),
          'last_read_at',rh.last_read_at
        )
        order by b.created_at desc,b.work_id
      )
      from public.bookmarks b
      join public.public_work_cards wc on wc.id=b.work_id
      left join public.reading_history rh
        on rh.user_id=b.user_id and rh.work_id=b.work_id
      where b.user_id=auth.uid() and public.can_read_work(b.work_id)
    ),'[]'::jsonb),
    'history',coalesce((
      select jsonb_agg(
        to_jsonb(wc)||jsonb_build_object(
          'last_chapter_id',rh.chapter_id,
          'progress',rh.progress_percent,
          'completed',rh.completed,
          'last_read_at',rh.last_read_at
        )
        order by rh.last_read_at desc
      )
      from public.reading_history rh
      join public.public_work_cards wc on wc.id=rh.work_id
      where rh.user_id=auth.uid()
    ),'[]'::jsonb),
    'shelves',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',s.id,
        'name',s.name,
        'slug',s.slug,
        'description',s.description,
        'visibility',s.visibility,
        'count',(select count(*) from public.shelf_items si where si.shelf_id=s.id),
        'updated_at',s.updated_at
      ) order by s.updated_at desc)
      from public.shelves s
      where s.owner_id=auth.uid()
    ),'[]'::jsonb)
  );
$$;
