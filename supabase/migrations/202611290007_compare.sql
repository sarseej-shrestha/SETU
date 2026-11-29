begin;
create table setu_private.exercise_templates (
 name text primary key, engine_revision text not null, planner jsonb not null
);
revoke all on setu_private.exercise_templates from public,anon,authenticated;
create function public.prepare_exercise(org uuid,incident uuid,expected bigint,request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;payload jsonb:=jsonb_build_array('prepare_exercise',incident,expected);receipt jsonb;t setu_private.exercise_templates;
 bindings jsonb:='{}';rid uuid;lot uuid:=gen_random_uuid();crew jsonb;rev bigint;t0 timestamptz:=clock_timestamp();snap jsonb;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=expected and mode='exercise' for update) then raise exception 'stale_revision';end if;
 if exists(select from public.planning_inputs where organization_id=org and incident_id=incident) then raise exception 'inputs_already_prepared';end if;
 select * into t from setu_private.exercise_templates where name='parallel-access';if not found then raise exception 'exercise_template_unavailable';end if;
 for crew in select value from jsonb_array_elements(t.planner->'crews') loop
 rid:=gen_random_uuid();bindings:=bindings||jsonb_build_object(crew->>'id',rid);
 insert into public.resources values(org,incident,rid,jsonb_build_object('crew',crew,'assignee',actor));end loop;
 insert into public.stock_lots values(org,incident,lot,(t.planner->>'stock_ml')::bigint);
 rev:=setu_private.bump(org,incident,actor,'exercise_prepared',incident);
 snap:=jsonb_build_object('engine_revision',t.engine_revision,'objective_version','water.v1','schema_version','water-plan.v1','planning_clock',t0,'valid_until',t0+interval '12 hours','planner',t.planner,'resource_bindings',bindings,'lot_id',lot,'input_revision',rev,'data_mode','exercise');
 insert into public.planning_inputs values(org,incident,rev,snap);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('revision',rev));
end $$;
create function public.compare_policies(org uuid,incident uuid,expected bigint,request uuid,coverage_bp integer,deadline integer,crew_ids text[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;payload jsonb:=jsonb_build_array('compare',incident,expected,coverage_bp,deadline,crew_ids);receipt jsonb;snap jsonb;crews jsonb;job uuid;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=expected for update) then raise exception 'stale_revision';end if;
 select snapshot into snap from public.planning_inputs where organization_id=org and incident_id=incident and input_revision=expected;
 if snap is null then raise exception 'missing_inputs';end if;
 if deadline is null or deadline not between 1 and (snap->'planner'->>'horizon_s')::int or coverage_bp is null or coverage_bp not between 0 and 10000 or coalesce(cardinality(crew_ids),0) not between 1 and 2 then raise exception 'unsupported_workload';end if;
 select jsonb_agg(c order by c->>'id') into crews from jsonb_array_elements(snap->'planner'->'crews') c where c->>'id'=any(crew_ids);
 if crews is null or jsonb_array_length(crews)<>cardinality(crew_ids) then raise exception 'invalid_resources';end if;
 snap:=jsonb_set(jsonb_set(jsonb_set(snap,'{planner,crews}',crews),'{planner,coverage_basis_points}',to_jsonb(coverage_bp)),'{planner,deadline_s}',to_jsonb(deadline));
 insert into public.solve_jobs(organization_id,incident_id,input_revision,snapshot,correlation_id,status) values(org,incident,expected,snap,request,'queued') returning id into job;
 return setu_private.save(org,actor,request,payload,jsonb_build_object('job_id',job));
end $$;
revoke all on function public.prepare_exercise(uuid,uuid,bigint,uuid), public.compare_policies(uuid,uuid,bigint,uuid,integer,integer,text[]) from public,anon;
grant execute on function public.prepare_exercise(uuid,uuid,bigint,uuid), public.compare_policies(uuid,uuid,bigint,uuid,integer,integer,text[]) to authenticated;
commit;
