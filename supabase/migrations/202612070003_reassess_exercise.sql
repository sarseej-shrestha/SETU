begin;
create function public.reassess_exercise(org uuid,incident uuid,expected bigint,request uuid,remaining_people integer,trajectory text,rationale text,positions_confirmed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=setu_private.authorize(org,array['coordinator']);payload jsonb:=jsonb_build_array('reassess.v1',incident,expected,remaining_people,trajectory,rationale,positions_confirmed);
 receipt jsonb;s jsonb;crews jsonb;worlds jsonb;stock bigint;rev bigint;t timestamptz:=clock_timestamp();
begin
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if not exists(select from public.incidents i where (i.organization_id,i.id,i.revision)=(org,incident,expected) and mode='exercise' and after_action is null for update) then raise exception 'stale_revision';end if;
 if positions_confirmed is not true or remaining_people is null or remaining_people not between 1 and 500 or trajectory is null or trajectory not in ('clear','temporary','sustained') or length(trim(coalesce(rationale,''))) not between 1 and 500 then raise exception 'invalid_setup';end if;
 select snapshot into s from public.planning_inputs where (organization_id,incident_id)=(org,incident) and snapshot->>'region_package'='robert.v1' order by input_revision limit 1;
 if s is null then raise exception 'missing_inputs';end if;
 select jsonb_agg(c order by c->>'id') into crews from jsonb_array_elements(s->'planner'->'crews') c
 where not exists(select from public.resource_reservations r where (r.organization_id,r.incident_id)=(org,incident) and r.resource_id=(s->'resource_bindings'->>(c->>'id'))::uuid and r.active);
 if crews is null then raise exception 'all_crews_committed';end if;
 select l.physical_ml-coalesce((select sum(r.reserved_ml-r.consumed_ml) from public.stock_reservations r where (r.organization_id,r.incident_id,r.lot_id)=(org,incident,l.id) and r.active),0)
 into strict stock from public.stock_lots l where (l.organization_id,l.incident_id,l.id)=(org,incident,(s->>'lot_id')::uuid);
 select planner->'worlds' into strict worlds from setu_private.exercise_templates where name='robert.v1';
 if trajectory='clear' then worlds:=jsonb_set(worlds,'{1,closures}','[]');elsif trajectory='temporary' then worlds:=jsonb_set(worlds,'{1,closures,0,2}','240');end if;
 s:=jsonb_set(jsonb_set(jsonb_set(jsonb_set(s,'{planner,worlds}',worlds),'{planner,crews}',crews),'{planner,services,0,people}',to_jsonb(remaining_people)),'{planner,stock_ml}',to_jsonb(stock));
 s:=jsonb_set(s,'{planner,actions,0,load_ml}',to_jsonb(least(stock,(s#>>'{planner,actions,0,load_ml}')::bigint)));
 s:=jsonb_set(s,'{planner,assumptions}',(s#>'{planner,assumptions}')||jsonb_build_array(format('Reassessment supersedes initial demand, stock and access: %s unserved people outside existing assignments; %s mL available; %s crossing. Coordinator confirms free crews at original start nodes. %s',remaining_people,stock,trajectory,rationale)));
 rev:=setu_private.bump(org,incident,actor,'exercise_reassessed',incident);
 s:=s||jsonb_build_object('planning_clock',t,'valid_until',t+interval '12 hours','input_revision',rev,'reassessment',payload);
 insert into public.planning_inputs values(org,incident,rev,s);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('revision',rev));
end $$;
revoke all on function public.reassess_exercise(uuid,uuid,bigint,uuid,integer,text,text,boolean) from public,anon;
grant execute on function public.reassess_exercise(uuid,uuid,bigint,uuid,integer,text,text,boolean) to authenticated;
commit;
