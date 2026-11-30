begin;
-- Live branch release requires both an active inspection and its planned result time.
create function setu_private.check_inspection_release() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select from public.incidents where organization_id=new.organization_id and id=new.incident_id and mode='live') and not exists(
   select from public.assignments a join public.solve_runs r on(r.organization_id,r.incident_id,r.id)=(a.organization_id,a.incident_id,a.run_id)
   cross join lateral jsonb_array_elements(a.commands->'initial') c
   cross join lateral jsonb_array_elements(r.snapshot->'planner'->'actions') action
   where (a.organization_id,a.incident_id,a.run_id,a.policy_hash)=(new.organization_id,new.incident_id,new.run_id,new.policy_hash)
     and c->>'crew'=a.commands->>'crew' and c->>'action'=action->>'id' and action->>'kind'='inspect'
     and a.state in ('underway','completed')
     and (r.snapshot->>'planning_clock')::timestamptz+(c->>'finish_s')::integer*interval '1 second'<=clock_timestamp()
 ) then raise exception 'inspection_result_pending';end if;
 return new;
end $$;
create trigger validate_live_observation before insert on public.policy_observations for each row execute function setu_private.check_inspection_release();
create function setu_private.check_actual_start() returns trigger language plpgsql set search_path='' as $$
begin
 if new.state='underway' and exists(select from public.incidents where organization_id=new.organization_id and id=new.incident_id and mode='live')
 and not exists(select from public.resource_reservations where organization_id=new.organization_id and incident_id=new.incident_id and assignment_id=new.id and active and interval @> clock_timestamp()) then raise exception 'reservation_outside_window';end if;
 return new;
end $$;
create trigger validate_live_start before update of state on public.assignments for each row execute function setu_private.check_actual_start();
commit;
