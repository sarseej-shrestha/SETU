begin;
create function public.prepare_robert_exercise(org uuid,incident uuid,expected bigint,request uuid,settings jsonb,trajectory text) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;payload jsonb:=jsonb_build_array('robert.v1',incident,expected,settings,trajectory);receipt jsonb;t setu_private.exercise_templates;
 k text; v jsonb; n integer; lo integer; hi integer; note text; units text; edge_list jsonb;
 bindings jsonb:='{}';rid uuid;lot uuid:=gen_random_uuid();crew jsonb;rev bigint;t0 timestamptz:=clock_timestamp();snap jsonb;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=expected and mode='exercise' for update) then raise exception 'stale_revision';end if;
 if exists(select from public.planning_inputs where organization_id=org and incident_id=incident) then raise exception 'inputs_already_prepared';end if;
 select * into t from setu_private.exercise_templates where name='robert.v1';if not found then raise exception 'exercise_template_unavailable';end if;
 if settings is null or jsonb_typeof(settings)<>'object' or trajectory is null or trajectory not in ('sustained','temporary','clear') then raise exception 'invalid_setup';end if;
 if (select count(*) from jsonb_object_keys(settings))<>5 then raise exception 'missing_inputs';end if;
 for k,lo,hi,units in select * from (values ('travel_percent',25,400,'percent'),('inspection_s',1,600,'s'),('people',1,500,'people'),('throughput_ml_h',1,500000,'mL/h'),('stock_ml',1,500000,'mL')) as bounds(key,minimum,maximum,unit) loop
   v:=settings->k;
   if v is null or jsonb_typeof(v)<>'object' or coalesce(v->>'value','') !~ '^[0-9]{1,6}$'
      or coalesce(v->>'provenance','') not in ('operator supplied','exercise assumption','measured','sourced estimate')
      or coalesce(v->>'unit','')<>units or length(trim(coalesce(v->>'source',''))) not between 1 and 200
      or coalesce(v->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'missing_inputs: %',k;end if;
   perform (v->>'date')::date;
   n:=(v->>'value')::int;
   if n not between lo and hi then raise exception 'invalid_setup: %',k;end if;
   note:=format('%s: %s %s %s (%s, %s).',v->>'provenance',k,n,units,v->>'source',v->>'date');
   t.planner:=jsonb_set(t.planner,'{assumptions}',(t.planner->'assumptions')||jsonb_build_array(note));
   case k
   when 'travel_percent' then
     select jsonb_agg(jsonb_set(e,'{seconds}',to_jsonb(((e->>'seconds')::int*n+99)/100)) order by pos) into edge_list from jsonb_array_elements(t.planner->'edges') with ordinality as edges(e,pos);
     t.planner:=jsonb_set(t.planner,'{edges}',edge_list);
   when 'inspection_s' then t.planner:=jsonb_set(t.planner,'{actions,1,duration_s}',to_jsonb(n));
   when 'people' then t.planner:=jsonb_set(t.planner,'{services,0,people}',to_jsonb(n));
   when 'throughput_ml_h' then t.planner:=jsonb_set(t.planner,'{services,0,throughput_ml_h}',to_jsonb(n));
   when 'stock_ml' then
     t.planner:=jsonb_set(jsonb_set(jsonb_set(jsonb_set(t.planner,'{stock_ml}',to_jsonb(n)),'{actions,0,load_ml}',to_jsonb(n)),'{crews,0,payload_ml}',to_jsonb(n)),'{crews,1,payload_ml}',to_jsonb(n));
   end case;
 end loop;
 if trajectory='clear' then t.planner:=jsonb_set(t.planner,'{worlds,1,closures}','[]');
 elsif trajectory='temporary' then t.planner:=jsonb_set(t.planner,'{worlds,1,closures,0,2}','240');end if;
 t.planner:=jsonb_set(t.planner,'{assumptions}',(t.planner->'assumptions')||jsonb_build_array('Exercise assumption: restriction scenario '||trajectory||'.'));
 for crew in select value from jsonb_array_elements(t.planner->'crews') loop
 rid:=gen_random_uuid();bindings:=bindings||jsonb_build_object(crew->>'id',rid);
 insert into public.resources values(org,incident,rid,jsonb_build_object('crew',crew,'assignee',actor));end loop;
 insert into public.stock_lots values(org,incident,lot,(t.planner->>'stock_ml')::bigint);
 rev:=setu_private.bump(org,incident,actor,'exercise_prepared',incident);
 snap:=jsonb_build_object('engine_revision',t.engine_revision,'objective_version','water.v1','schema_version','water-plan.v1','planning_clock',t0,'valid_until',t0+interval '12 hours','planner',t.planner,'resource_bindings',bindings,'lot_id',lot,'input_revision',rev,'data_mode','exercise','setup',settings,'region_package','robert.v1');
 insert into public.planning_inputs values(org,incident,rev,snap);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('revision',rev));
end $$;
revoke all on function public.prepare_robert_exercise(uuid,uuid,bigint,uuid,jsonb,text) from public,anon;
grant execute on function public.prepare_robert_exercise(uuid,uuid,bigint,uuid,jsonb,text) to authenticated;
commit;
