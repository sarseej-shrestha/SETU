begin;
alter table public.solve_jobs add column request_sequence bigint generated always as identity;
create index solve_request_order on public.solve_jobs(organization_id,incident_id,request_sequence desc);
create or replace function public.finish_solve(org uuid,incident uuid,job uuid,token uuid,output jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare j public.solve_jobs; run uuid;
begin
 perform 1 from public.incidents where organization_id=org and id=incident for update;
 select * into j from public.solve_jobs where organization_id=org and incident_id=incident and id=job for update;
 if not found or j.status<>'leased' or j.lease_owner<>session_user or j.lease_token is distinct from token or j.lease_expires<=clock_timestamp()
 or not exists(select from public.ingestion_scopes where principal=session_user and organization_id=org) then raise exception 'lease_expired'; end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=j.input_revision) or exists(select from public.solve_jobs newer where newer.organization_id=org and newer.incident_id=incident and newer.request_sequence>j.request_sequence) then
 update public.solve_jobs set status='dead',lease_token=null where organization_id=org and incident_id=incident and id=job;return null;end if;
 if output is null then
 update public.solve_jobs set status=case when attempts>=3 then 'dead' else 'queued' end,due_at=clock_timestamp()+interval '5 seconds'*attempts,lease_token=null
 where organization_id=org and incident_id=incident and id=job;return null;end if;
 insert into public.solve_runs(organization_id,incident_id,job_id,snapshot,input_hash,result)
 values(org,incident,job,j.snapshot,encode(extensions.digest(j.snapshot::text,'sha256'),'hex'),output) returning id into run;
 update public.solve_jobs set status='complete',lease_token=null where organization_id=org and incident_id=incident and id=job;return run;
end $$;
create or replace function public.get_operational_state(org uuid,incident uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
  'id',i.id,'organization_id',i.organization_id,'title',i.title,'timezone',i.timezone,'mode',i.mode,'revision',i.revision,
  'reports',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'received',r.received_at,'description',r.description,'review',e.record->>'review') order by r.received_at desc) from public.field_reports r left join public.evidence e on (e.organization_id,e.incident_id,e.id)=(r.organization_id,r.incident_id,r.id) where (r.organization_id,r.incident_id)=(i.organization_id,i.id)),'[]'),
  'restrictions',coalesce((select jsonb_agg(to_jsonb(a)) from public.asset_restrictions a where (a.organization_id,a.incident_id)=(i.organization_id,i.id)),'[]'),
  'input',(select p.snapshot->'planner' from public.planning_inputs p where (p.organization_id,p.incident_id,p.input_revision)=(i.organization_id,i.id,i.revision)),
  'prepared',exists(select from public.planning_inputs p where(p.organization_id,p.incident_id)=(i.organization_id,i.id)),
  'job',(select jsonb_build_object('id',j.id,'status',j.status,'attempts',j.attempts,'revision',j.input_revision) from public.solve_jobs j where (j.organization_id,j.incident_id)=(i.organization_id,i.id) order by j.request_sequence desc limit 1),
  'run',(select jsonb_build_object('id',r.id,'revision',j.input_revision,'job_id',r.job_id,'input_hash',r.input_hash,'result',r.result,'assumptions',r.snapshot->'planner'->'assumptions','clock',r.snapshot->'planning_clock') from public.solve_runs r join public.solve_jobs j on (j.organization_id,j.incident_id,j.id)=(r.organization_id,r.incident_id,r.job_id) where (r.organization_id,r.incident_id)=(i.organization_id,i.id) order by j.request_sequence desc limit 1),
  'assignments',coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from public.assignments a where (a.organization_id,a.incident_id)=(i.organization_id,i.id)),'[]'),
  'observations',coalesce((select jsonb_agg(to_jsonb(o) order by o.received_at) from public.policy_observations o where (o.organization_id,o.incident_id)=(i.organization_id,i.id)),'[]'),
  'stock',coalesce((select jsonb_agg(jsonb_build_object('lot',l.id,'physical_ml',l.physical_ml,'reserved_ml',coalesce((select sum(s.reserved_ml-s.consumed_ml) from public.stock_reservations s where(s.organization_id,s.incident_id,s.lot_id)=(l.organization_id,l.incident_id,l.id) and s.active),0))) from public.stock_lots l where (l.organization_id,l.incident_id)=(i.organization_id,i.id)),'[]')
 ) from public.incidents i where i.organization_id=org and i.id=incident
$$;

create function setu_private.validate_selected_run() returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select from public.solve_runs r where r.organization_id=new.organization_id and r.incident_id=new.incident_id and r.id=new.run_id and r.job_id=(select j.id from public.solve_jobs j where j.organization_id=new.organization_id and j.incident_id=new.incident_id order by j.request_sequence desc limit 1)) then raise exception 'stale_revision';end if;
 return new;
end $$;
create trigger reject_superseded_run before insert on public.approved_policies for each row execute function setu_private.validate_selected_run();
commit;
