begin;
create schema if not exists setu_private;
revoke all on schema setu_private from public,anon,authenticated;
create table public.planning_inputs (
 organization_id uuid not null,incident_id uuid not null,input_revision bigint not null,
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object'),
 primary key(organization_id,incident_id,input_revision),
 foreign key(organization_id,incident_id,input_revision) references public.incident_revisions
);
alter table public.planning_inputs enable row level security;
revoke all on public.planning_inputs from public,anon,authenticated;
create policy planning_member on public.planning_inputs for select to authenticated using(organization_id in(select organization_id from public.memberships where user_id=(select auth.uid())));
grant select on public.planning_inputs to authenticated;

create function setu_private.authorize(org uuid,roles text[]) returns uuid language plpgsql set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or not exists(select from public.memberships where organization_id=org and user_id=actor and role=any(roles) for share) then
 raise exception 'authorization_failure' using errcode='42501'; end if;
 return actor;
end $$;
create function setu_private.previous(org uuid,actor uuid,request uuid,payload jsonb) returns jsonb language plpgsql set search_path='' as $$
declare saved public.idempotency_requests;
begin
 if request is null then raise exception 'missing_inputs'; end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text||actor::text||request::text,0));
 select * into saved from public.idempotency_requests where organization_id=org and actor_id=actor and request_id=request;
 if found and saved.payload_hash<>extensions.digest(payload::text,'sha256') then raise exception 'payload_mismatch'; end if;
 return saved.receipt;
end $$;
create function setu_private.save(org uuid,actor uuid,request uuid,payload jsonb,result jsonb) returns jsonb language sql set search_path='' as $$
 insert into public.idempotency_requests values(org,actor,request,extensions.digest(payload::text,'sha256'),result) returning receipt
$$;
create function setu_private.bump(org uuid,incident uuid,actor uuid,event text,subject uuid) returns bigint language plpgsql set search_path='' as $$
declare rev bigint;
begin
 update public.incidents set revision=revision+1 where organization_id=org and id=incident returning revision into strict rev;
 insert into public.incident_revisions values(org,incident,rev,now(),event);
 insert into public.audit_events(organization_id,incident_id,actor_id,event_type,subject_id) values(org,incident,actor,event,subject);
 return rev;
end $$;
create function public.request_solve(org uuid,incident uuid,expected bigint,request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid; payload jsonb:=jsonb_build_array('solve',incident,expected); result jsonb; snap jsonb; job uuid;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 result:=setu_private.previous(org,actor,request,payload); if result is not null then return result;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=expected for update) then raise exception 'stale_revision'; end if;
 select snapshot into snap from public.planning_inputs where organization_id=org and incident_id=incident and input_revision=expected;
 if snap is null then raise exception 'missing_inputs'; end if;
 insert into public.solve_jobs(organization_id,incident_id,input_revision,snapshot,correlation_id,status) values(org,incident,expected,snap,request,'queued') returning id into job;
 return setu_private.save(org,actor,request,payload,jsonb_build_object('job_id',job));
end $$;

create role setu_solver nologin;
-- Workers can claim and publish only within the organization's provisioned scope.
create function public.claim_solve() returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.solve_jobs;
begin
 update public.solve_jobs x set status='dead',lease_token=null where x.status='leased' and x.lease_expires<=clock_timestamp() and x.attempts>=3
 and exists(select from public.ingestion_scopes s where s.principal=session_user and s.organization_id=x.organization_id);
 select x.* into j from public.solve_jobs x where x.attempts<3 and ((x.status='queued' and x.due_at<=clock_timestamp()) or (x.status='leased' and x.lease_expires<=clock_timestamp()))
 and exists(select from public.ingestion_scopes s where s.principal=session_user and s.organization_id=x.organization_id)
 order by x.due_at,x.id for update skip locked limit 1;
 if not found then return null; end if;
 update public.solve_jobs set status='leased',lease_owner=session_user,lease_token=gen_random_uuid(),lease_expires=clock_timestamp()+interval '30 seconds',attempts=attempts+1
 where organization_id=j.organization_id and incident_id=j.incident_id and id=j.id returning * into j;
 return to_jsonb(j);
end $$;
create function public.finish_solve(org uuid,incident uuid,job uuid,token uuid,output jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare j public.solve_jobs; run uuid;
begin
 perform 1 from public.incidents where organization_id=org and id=incident for update;
 select * into j from public.solve_jobs where organization_id=org and incident_id=incident and id=job for update;
 if not found or j.status<>'leased' or j.lease_owner<>session_user or j.lease_token is distinct from token or j.lease_expires<=clock_timestamp()
 or not exists(select from public.ingestion_scopes where principal=session_user and organization_id=org) then raise exception 'lease_expired'; end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=j.input_revision) then
 update public.solve_jobs set status='dead',lease_token=null where organization_id=org and incident_id=incident and id=job;return null;end if;
 if output is null then
 update public.solve_jobs set status=case when attempts>=3 then 'dead' else 'queued' end,due_at=clock_timestamp()+interval '5 seconds'*attempts,lease_token=null
 where organization_id=org and incident_id=incident and id=job;return null;end if;
 insert into public.solve_runs(organization_id,incident_id,job_id,snapshot,input_hash,result)
 values(org,incident,job,j.snapshot,encode(extensions.digest(j.snapshot::text,'sha256'),'hex'),output) returning id into run;
 update public.solve_jobs set status='complete',lease_token=null where organization_id=org and incident_id=incident and id=job;return run;
end $$;
revoke all on function public.claim_solve(), public.finish_solve(uuid,uuid,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.claim_solve(), public.finish_solve(uuid,uuid,uuid,uuid,jsonb) to setu_solver;
revoke all on function public.request_solve(uuid,uuid,bigint,uuid) from public,anon;
grant execute on function public.request_solve(uuid,uuid,bigint,uuid) to authenticated;
commit;
