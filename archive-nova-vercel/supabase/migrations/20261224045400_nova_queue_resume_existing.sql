-- Resume only a live existing queue identity. No new reservation on a stale refresh.
create function public.nova_queue_resume(ticket_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,nova_queue as $$
declare cfg nova_queue.settings%rowtype; t nova_queue.tickets%rowtype; ts timestamptz; pos bigint;
begin
 if ticket_id is null then return jsonb_build_object('state','expired'); end if;
 select * into strict cfg from nova_queue.settings where singleton for update;
 if not cfg.enabled then return jsonb_build_object('state','disabled'); end if;
 ts:=clock_timestamp();
 select * into t from nova_queue.tickets where id=ticket_id;
 if not found then return jsonb_build_object('state','expired'); end if;
 if t.finished_at is not null then return jsonb_build_object('state','finished'); end if;
 if t.claimed_at is null and ((t.admitted_until is null and t.waiting_until<=ts) or t.admitted_until<=ts) then
  return jsonb_build_object('state','expired');
 end if;
 if t.claimed_at is not null then return jsonb_build_object('state','processing'); end if;
 if t.last_polled_at>ts-interval '8 seconds' then return jsonb_build_object('state','rate_limited','retry_after',8); end if;
 -- Existing waiting lease may be refreshed; an admission is never extended or allocated by resume.
 update nova_queue.tickets set last_polled_at=ts,waiting_until=ts+interval '2 minutes' where id=ticket_id;
 if t.admitted_until is not null then return jsonb_build_object('state','admitted','expires_at',t.admitted_until); end if;
 select count(*) into pos from nova_queue.tickets where finished_at is null and claimed_at is null
  and admitted_until is null and waiting_until>ts and sequence_id<=t.sequence_id;
 return jsonb_build_object('state','waiting','position',pos);
end; $$;
revoke all on function public.nova_queue_resume(uuid) from public,anon,authenticated,service_role;
grant execute on function public.nova_queue_resume(uuid) to service_role;
