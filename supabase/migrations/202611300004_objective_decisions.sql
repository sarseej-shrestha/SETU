begin;
-- Apply the same incident mode and revision checks to every queue entry point.
create function setu_private.bind_solve_snapshot() returns trigger language plpgsql set search_path='' as $$
declare mode text; objective text:=coalesce(new.snapshot->>'objective_version','water.v1');
begin
 select i.mode into strict mode from public.incidents i where (i.organization_id,i.id)=(new.organization_id,new.incident_id);
 if objective not in ('water.v1','water.leximax.v2') then raise exception 'unsupported_objective';end if;
 if objective<>'water.v1' and mode<>'exercise' then raise exception 'exercise_only';end if;
 new.snapshot:=new.snapshot||jsonb_build_object('data_mode',mode,'objective_version',objective,'input_revision',new.input_revision,'decision_contract','decision.v1');
 return new;
end $$;
create trigger bind_solve_snapshot before insert on public.solve_jobs for each row execute function setu_private.bind_solve_snapshot();
create or replace function public.claim_solve() returns jsonb language plpgsql security definer set search_path='' as $$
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
 return to_jsonb(j)||jsonb_build_object('input_hash',encode(extensions.digest(j.snapshot::text,'sha256'),'hex'));
end $$;
create function public.compare_objective(org uuid,incident uuid,expected bigint,request uuid,coverage_bp integer,deadline integer,crew_ids text[],objective text) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;payload jsonb:=jsonb_build_array('compare',incident,expected,coverage_bp,deadline,crew_ids);receipt jsonb;snap jsonb;crews jsonb;job uuid;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 if objective is null or objective not in ('water.v1','water.leximax.v2') then raise exception 'unsupported_objective';end if;
 if objective<>'water.v1' then payload:=payload||jsonb_build_array(objective);end if;
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=expected for update) then raise exception 'stale_revision';end if;
 select snapshot into snap from public.planning_inputs where organization_id=org and incident_id=incident and input_revision=expected;
 if snap is null then raise exception 'missing_inputs';end if;
 if deadline is null or deadline not between 1 and (snap->'planner'->>'horizon_s')::int or coverage_bp is null or coverage_bp not between 0 and 10000 or coalesce(cardinality(crew_ids),0) not between 1 and 2 then raise exception 'unsupported_workload';end if;
 select jsonb_agg(c order by c->>'id') into crews from jsonb_array_elements(snap->'planner'->'crews') c where c->>'id'=any(crew_ids);
 if crews is null or jsonb_array_length(crews)<>cardinality(crew_ids) then raise exception 'invalid_resources';end if;
 snap:=jsonb_set(jsonb_set(jsonb_set(snap,'{planner,crews}',crews),'{planner,coverage_basis_points}',to_jsonb(coverage_bp)),'{planner,deadline_s}',to_jsonb(deadline));
 snap:=jsonb_set(snap,'{objective_version}',to_jsonb(objective));
 insert into public.solve_jobs(organization_id,incident_id,input_revision,snapshot,correlation_id,status) values(org,incident,expected,snap,request,'queued') returning id into job;
 return setu_private.save(org,actor,request,payload,jsonb_build_object('job_id',job));
end $$;
create or replace function public.compare_policies(org uuid,incident uuid,expected bigint,request uuid,coverage_bp integer,deadline integer,crew_ids text[]) returns jsonb language sql security invoker set search_path='' as $$
 select public.compare_objective(org,incident,expected,request,coverage_bp,deadline,crew_ids,'water.v1')
$$;
revoke all on function public.compare_objective(uuid,uuid,bigint,uuid,integer,integer,text[],text) from public,anon;
grant execute on function public.compare_objective(uuid,uuid,bigint,uuid,integer,integer,text[],text) to authenticated;

-- Derive historical provenance from immutable runs, including pre-decision.v1 records.
create function setu_private.decision_for(org uuid,incident uuid,run uuid,policy text)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('objective_version',coalesce(r.snapshot->>'objective_version','water.v1'),'data_mode',i.mode,
 'engine_revision',r.snapshot->>'engine_revision','input_revision',j.input_revision,'input_hash',r.input_hash,'run_id',r.id,'policy_hash',policy)
 from public.solve_runs r join public.solve_jobs j on (j.organization_id,j.incident_id,j.id)=(r.organization_id,r.incident_id,r.job_id)
 join public.incidents i on (i.organization_id,i.id)=(r.organization_id,r.incident_id)
 where (r.organization_id,r.incident_id,r.id)=(org,incident,run)
$$;
alter table public.assignments add column decision jsonb;
alter table public.approved_policies add column decision jsonb;
alter table public.audit_events add column decision jsonb;
create function setu_private.attach_decision() returns trigger language plpgsql set search_path='' as $$
begin
 new.decision:=setu_private.decision_for(new.organization_id,new.incident_id,new.run_id,new.policy_hash);
 return new;
end $$;
create trigger assignment_decision before insert on public.assignments for each row execute function setu_private.attach_decision();
create trigger approval_decision before insert on public.approved_policies for each row execute function setu_private.attach_decision();
update public.approved_policies a set decision=setu_private.decision_for(a.organization_id,a.incident_id,a.run_id,a.policy_hash);
update public.assignments a set decision=setu_private.decision_for(a.organization_id,a.incident_id,a.run_id,a.policy_hash);
update public.audit_events e set decision=a.decision from public.approved_policies a
 where e.event_type='policy_approved' and (e.organization_id,e.incident_id,e.subject_id)=(a.organization_id,a.incident_id,a.run_id);
update public.audit_events e set decision=a.decision from public.assignments a
 where (e.organization_id,e.incident_id,e.subject_id)=(a.organization_id,a.incident_id,a.id);
create function setu_private.audit_assignment_decision() returns trigger language plpgsql set search_path='' as $$
begin
 select a.decision into new.decision from public.assignments a where (a.organization_id,a.incident_id,a.id)=(new.organization_id,new.incident_id,new.subject_id);
 return new;
end $$;
create trigger audit_assignment_decision before insert on public.audit_events for each row execute function setu_private.audit_assignment_decision();
create function setu_private.audit_approved_decision() returns trigger language plpgsql set search_path='' as $$
begin
 update public.audit_events set decision=new.decision where event_type='policy_approved' and (organization_id,incident_id,subject_id)=(new.organization_id,new.incident_id,new.run_id);
 return new;
end $$;
create trigger audit_approved_decision after insert on public.approved_policies for each row execute function setu_private.audit_approved_decision();

-- Keep the original checked reservation transaction behind both public entry points.
alter function public.approve_policy(uuid,uuid,uuid,text,bigint,uuid) set schema setu_private;
revoke all on function setu_private.approve_policy(uuid,uuid,uuid,text,bigint,uuid) from public,anon,authenticated;
create function public.approve_objective(org uuid,incident uuid,run uuid,policy text,expected bigint,request uuid,objective text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d jsonb; bound jsonb; stored jsonb;
begin
 perform setu_private.authorize(org,array['coordinator']);
 if objective is null or objective not in ('water.v1','water.leximax.v2') then raise exception 'unsupported_objective';end if;
 d:=setu_private.decision_for(org,incident,run,policy);
 if d is null then raise exception 'stale_revision';end if;
 if d->>'objective_version' is distinct from objective then raise exception 'objective_mismatch';end if;
 if objective<>'water.v1' and d->>'data_mode'<>'exercise' then raise exception 'exercise_only';end if;
 select r.snapshot,p into bound,stored from public.solve_runs r cross join lateral jsonb_array_elements(r.result->'alternatives') p
 where (r.organization_id,r.incident_id,r.id)=(org,incident,run) and p->>'policy_hash'=policy;
 if stored is null or (bound->>'decision_contract'='decision.v1' and stored->'decision' is distinct from (d-'run_id'-'policy_hash')) then raise exception 'payload_mismatch';end if;
 return setu_private.approve_policy(org,incident,run,policy,expected,request)||jsonb_build_object('decision',d);
end $$;
create function public.approve_policy(org uuid,incident uuid,run uuid,policy text,expected bigint,request uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select public.approve_objective(org,incident,run,policy,expected,request,'water.v1')
$$;
revoke all on function public.approve_policy(uuid,uuid,uuid,text,bigint,uuid), public.approve_objective(uuid,uuid,uuid,text,bigint,uuid,text) from public,anon;
grant execute on function public.approve_policy(uuid,uuid,uuid,text,bigint,uuid), public.approve_objective(uuid,uuid,uuid,text,bigint,uuid,text) to authenticated;
-- Preserve existing captured bytes while making their as-of approval identity readable.
alter function public.get_handover(uuid,uuid,bigint) set schema setu_private;
revoke all on function setu_private.get_handover(uuid,uuid,bigint) from public,anon,authenticated;
create function public.get_handover(org uuid,incident uuid,expected bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare doc jsonb; binding jsonb;
begin
 doc:=setu_private.get_handover(org,incident,expected);
 select a.decision into binding from public.approved_policies a where (a.organization_id,a.incident_id)=(org,incident) and a.revision<=expected order by a.revision desc limit 1;
 return doc||jsonb_build_object('decision',binding);
end $$;
revoke all on function public.get_handover(uuid,uuid,bigint) from public,anon;
grant execute on function public.get_handover(uuid,uuid,bigint) to authenticated;
commit;
