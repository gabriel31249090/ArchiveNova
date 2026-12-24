-- QA only. Refresh is not a way to obtain new reservations or extend an admission.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); missing uuid:=gen_random_uuid(); seq bigint; until_before timestamptz; status jsonb;
begin
 if exists(select 1 from nova_queue.tickets) or (select enabled from nova_queue.settings where singleton) then raise exception 'QA_ONLY_EMPTY_QUEUE_REQUIRED'; end if;
 if has_function_privilege('anon','public.nova_queue_resume(uuid)','execute') or has_function_privilege('authenticated','public.nova_queue_resume(uuid)','execute') or not has_function_privilege('service_role','public.nova_queue_resume(uuid)','execute') then raise exception 'resume grants invalid'; end if;
 if public.nova_queue_resume(a)->>'state'<>'disabled' then raise exception 'disabled bypass'; end if;
 update nova_queue.settings set enabled=true,capacity=1 where singleton;
 if public.nova_queue_resume(missing)->>'state'<>'expired' or exists(select 1 from nova_queue.tickets) then raise exception 'unknown refresh created a ticket'; end if;
 if public.nova_queue_poll(a)->>'state'<>'admitted' then raise exception 'fixture admission failed'; end if;
 if public.nova_queue_poll(b)->>'state'<>'waiting' then raise exception 'fixture waiting failed'; end if;
 select admitted_until into until_before from nova_queue.tickets where id=a;
 select sequence_id into seq from nova_queue.tickets where id=b;
 if public.nova_queue_resume(b)->>'state'<>'rate_limited' then raise exception 'resume rate bypass'; end if;
 update nova_queue.tickets set last_polled_at=clock_timestamp()-interval '9 seconds' where id in(a,b);
 status:=public.nova_queue_resume(b);
 if status->>'state'<>'waiting' or (status->>'position')::int<>1 or (select sequence_id from nova_queue.tickets where id=b)<>seq then raise exception 'position not preserved'; end if;
 if public.nova_queue_resume(a)->>'state'<>'admitted' or (select admitted_until from nova_queue.tickets where id=a) is distinct from until_before then raise exception 'admission extended'; end if;
 update nova_queue.tickets set admitted_until=clock_timestamp()-interval '1 second',last_polled_at=clock_timestamp()-interval '9 seconds' where id=a;
 if public.nova_queue_resume(a)->>'state'<>'expired' then raise exception 'expired admission revived'; end if;
 if (select count(*) from nova_queue.tickets)<>2 then raise exception 'refresh allocated/removed tickets'; end if;
 update nova_queue.tickets set waiting_until=clock_timestamp()-interval '1 second',last_polled_at=clock_timestamp()-interval '9 seconds' where id=b;
 if public.nova_queue_resume(b)->>'state'<>'expired' then raise exception 'expired waiting position revived'; end if;
end $$;
rollback;
