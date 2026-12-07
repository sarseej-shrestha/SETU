begin;
create table setu_private.demo_wakes (
  digest bytea primary key, organization_id uuid not null, incident_id uuid not null,
  job_id uuid not null, actor uuid not null, expires timestamptz not null,
  unique(organization_id,incident_id,job_id,actor),
  foreign key(organization_id,incident_id,job_id) references public.solve_jobs
);
revoke all on setu_private.demo_wakes from public,anon,authenticated;
create function public.issue_demo_wake(org uuid, incident uuid, job uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=setu_private.authorize(org,array['coordinator']); ticket uuid:=gen_random_uuid();
begin
 if not exists(select from public.solve_jobs j join public.incidents i on (i.organization_id,i.id)=(j.organization_id,j.incident_id)
   where (j.organization_id,j.incident_id,j.id)=(org,incident,job) and i.mode='exercise' and j.input_revision=i.revision
   and j.status in ('queued','leased') and j.snapshot->'planner'->>'district'='robert-exercise.v1') then raise exception 'exercise_job_unavailable';end if;
 delete from setu_private.demo_wakes where expires<=now();
 insert into setu_private.demo_wakes values(extensions.digest(ticket::text,'sha256'),org,incident,job,actor_id,now()+interval '3 minutes')
 on conflict(organization_id,incident_id,job_id,actor) do update set digest=excluded.digest,expires=excluded.expires;
 return ticket;
end $$;
create function public.claim_demo_wake(ticket uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare w setu_private.demo_wakes; j public.solve_jobs;
begin
 delete from setu_private.demo_wakes t where t.digest=extensions.digest(ticket::text,'sha256') and t.expires>now()
 and exists(select from public.ingestion_scopes s where s.principal=session_user and s.organization_id=t.organization_id)
 returning * into w;
 if not found or not exists(select from public.memberships where organization_id=w.organization_id and user_id=w.actor and role='coordinator') then raise exception 'invalid_ticket';end if;
 update public.solve_jobs q set status='leased',lease_owner=session_user,lease_token=gen_random_uuid(),lease_expires=clock_timestamp()+interval '30 seconds',attempts=q.attempts+1
 where (q.organization_id,q.incident_id,q.id)=(w.organization_id,w.incident_id,w.job_id) and q.attempts<3
 and ((q.status='queued' and q.due_at<=clock_timestamp()) or (q.status='leased' and q.lease_expires<=clock_timestamp()))
 and exists(select from public.incidents i where (i.organization_id,i.id,i.revision)=(q.organization_id,q.incident_id,q.input_revision) and i.mode='exercise')
 returning * into j;
 if not found then return null;end if;
 return to_jsonb(j)||jsonb_build_object('input_hash',encode(extensions.digest(j.snapshot::text,'sha256'),'hex'));
end $$;
revoke all on function public.issue_demo_wake(uuid,uuid,uuid), public.claim_demo_wake(uuid) from public,anon,authenticated;
grant execute on function public.issue_demo_wake(uuid,uuid,uuid) to authenticated;
grant execute on function public.claim_demo_wake(uuid) to setu_solver;
commit;
