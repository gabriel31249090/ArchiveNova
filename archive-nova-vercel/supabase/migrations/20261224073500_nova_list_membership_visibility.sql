-- A public list must not reveal memberships or notes for works the viewer cannot read.
-- Preserve owner access to their own association, including removal of unavailable works.
alter policy series_works_read on public.series_works using (
  exists(select 1 from public.series s where s.id=series_works.series_id and
    (s.owner_id=(select auth.uid()) or (s.visibility in ('PUBLIC','UNLISTED') and public.can_read_work(series_works.work_id))))
);
alter policy collection_works_read on public.collection_works using (
  exists(select 1 from public.collections c where c.id=collection_works.collection_id and
    (c.owner_id=(select auth.uid()) or (c.visibility in ('PUBLIC','UNLISTED') and public.can_read_work(collection_works.work_id))))
);
alter policy shelf_items_read on public.shelf_items using (
  exists(select 1 from public.shelves s where s.id=shelf_items.shelf_id and
    (s.owner_id=(select auth.uid()) or (s.visibility in ('PUBLIC','UNLISTED') and public.can_read_work(shelf_items.work_id))))
);
-- Match existing RPC ownership/access rules for direct DML paths.
alter policy series_works_owner_write_insert on public.series_works with check (
  exists(select 1 from public.series s where s.id=series_works.series_id and s.owner_id=(select auth.uid()))
  and exists(select 1 from public.works w where w.id=series_works.work_id and w.creator_id=(select auth.uid()) and w.deleted_at is null)
);
alter policy series_works_owner_write_update on public.series_works with check (
  exists(select 1 from public.series s where s.id=series_works.series_id and s.owner_id=(select auth.uid()))
  and exists(select 1 from public.works w where w.id=series_works.work_id and w.creator_id=(select auth.uid()) and w.deleted_at is null)
);
alter policy collection_works_owner_write_insert on public.collection_works with check (
  exists(select 1 from public.collections c where c.id=collection_works.collection_id and c.owner_id=(select auth.uid()))
  and public.can_read_work(collection_works.work_id)
  and (added_by is null or added_by=(select auth.uid()))
);
alter policy collection_works_owner_write_update on public.collection_works with check (
  exists(select 1 from public.collections c where c.id=collection_works.collection_id and c.owner_id=(select auth.uid()))
  and public.can_read_work(collection_works.work_id)
  and (added_by is null or added_by=(select auth.uid()))
);
alter policy shelf_items_owner_write_insert on public.shelf_items with check (
  exists(select 1 from public.shelves s where s.id=shelf_items.shelf_id and s.owner_id=(select auth.uid()))
  and public.can_read_work(shelf_items.work_id)
);
alter policy shelf_items_owner_write_update on public.shelf_items with check (
  exists(select 1 from public.shelves s where s.id=shelf_items.shelf_id and s.owner_id=(select auth.uid()))
  and public.can_read_work(shelf_items.work_id)
);
