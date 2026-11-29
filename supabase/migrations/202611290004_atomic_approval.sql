begin;
alter table public.assignments add column commands jsonb not null default '{}';
alter table public.assignments add column outcome text;
alter table public.assignments add column assignee uuid references auth.users;
create function public.approve_policy(org uuid,incident uuid,run uuid,policy text,expected bigint,request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid; payload jsonb:=jsonb_build_array('approve',incident,run,policy,expected); receipt jsonb; r public.solve_runs;
 chosen jsonb; crew jsonb; rid uuid; lot uuid; anchor timestamptz; start_s int; end_s int; qty bigint; physical bigint; promised bigint;
 assignment uuid; ids uuid[]:='{}'; rev bigint; bindings jsonb; mode text; active_resource public.resources;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt; end if;
 select i.mode into mode from public.incidents i where organization_id=org and id=incident and revision=expected for update;
 if not found then raise exception 'stale_revision';end if;
 select sr.* into r from public.solve_runs sr join public.solve_jobs j on (j.organization_id,j.incident_id,j.id)=(sr.organization_id,sr.incident_id,sr.job_id)
 where sr.organization_id=org and sr.incident_id=incident and sr.id=run and j.input_revision=expected and j.status='complete';
 if not found then raise exception 'stale_revision'; end if;
 if r.result->>'status' not in ('complete_within_declared_space','feasible_incomplete') then raise exception 'no_feasible_policy';end if;
 select p into chosen from jsonb_array_elements(r.result->'alternatives') p where p->>'policy_hash'=policy;
 if chosen is null then raise exception 'payload_mismatch'; end if;
 anchor:=(r.snapshot->>'planning_clock')::timestamptz; bindings:=r.snapshot->'resource_bindings';lot:=(r.snapshot->>'lot_id')::uuid;
 if anchor is null or bindings is null or lot is null or r.snapshot->>'valid_until' is null then raise exception 'missing_inputs';end if;
 if (r.snapshot->>'valid_until')::timestamptz<=clock_timestamp() then raise exception 'stale_revision';end if;
 perform 1 from public.resources where organization_id=org and incident_id=incident order by id for update;
 select physical_ml into physical from public.stock_lots where organization_id=org and incident_id=incident and id=lot for update;
 if not found then raise exception 'missing_inputs';end if;
 select coalesce(sum(reserved_ml-consumed_ml),0) into promised from public.stock_reservations where organization_id=org and incident_id=incident and lot_id=lot and active;
 for crew in select value from jsonb_array_elements(r.snapshot->'planner'->'crews') order by value->>'id' loop
   rid:=(bindings->>(crew->>'id'))::uuid;
   select * into active_resource from public.resources where organization_id=org and incident_id=incident and id=rid;
   if not found or active_resource.record->'crew' is distinct from crew then raise exception 'resource_conflict';end if;
   -- Reserve the envelope of all compatible histories. Only one branch can execute.
   with variants as (
     select b->>0 as obs,c from jsonb_array_elements(chosen->'branches') b
     cross join lateral jsonb_array_elements((chosen->'initial')||(b->1)) c
     where c->>'crew'=crew->>'id'
   ), per_outcome as (
     select obs,min((c->>'start_s')::int) lo,max((c->>'finish_s')::int) hi,sum((c->>'load_ml')::bigint) ml from variants group by obs
   ) select min(lo),max(hi),max(ml) into start_s,end_s,qty from per_outcome;
   if start_s is null then continue;end if;
   if mode='live' and anchor+start_s*interval '1 second'<clock_timestamp() then raise exception 'stale_revision';end if;
   if promised+qty>physical then raise exception 'insufficient_stock';end if;
   insert into public.assignments(organization_id,incident_id,run_id,policy_hash,resource_id,state,commands,assignee)
   values(org,incident,run,policy,rid,'reserved',jsonb_build_object('crew',crew->>'id','initial',chosen->'initial','branches',chosen->'branches','planning_clock',anchor),(active_resource.record->>'assignee')::uuid)
   returning id into assignment;
   insert into public.resource_reservations values(org,incident,assignment,rid,tstzrange(anchor+start_s*interval '1 second',anchor+end_s*interval '1 second','[)'),true);
   if qty>0 then insert into public.stock_reservations(organization_id,incident_id,assignment_id,lot_id,reserved_ml) values(org,incident,assignment,lot,qty);end if;
   promised:=promised+qty;
   ids:=array_append(ids,assignment);
 end loop;
 rev:=setu_private.bump(org,incident,actor,'policy_approved',run);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('assignments',ids,'revision',rev,'policy_hash',policy));
exception when exclusion_violation then raise exception 'resource_conflict';
end $$;
revoke all on function public.approve_policy(uuid,uuid,uuid,text,bigint,uuid) from public,anon;
grant execute on function public.approve_policy(uuid,uuid,uuid,text,bigint,uuid) to authenticated;

create function public.update_assignment(org uuid,incident uuid,assignment uuid,expected bigint,target text,note text,consumed_ml bigint,request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid; payload jsonb:=jsonb_build_array('assignment',incident,assignment,expected,target,note,consumed_ml); receipt jsonb; a public.assignments; lot public.stock_reservations; rev bigint;
begin
 actor:=setu_private.authorize(org,array['field','coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 perform 1 from public.incidents where organization_id=org and id=incident for update;
 select * into a from public.assignments where organization_id=org and incident_id=incident and id=assignment for update;
 if not found or (a.assignee is distinct from actor and not exists(select from public.memberships where organization_id=org and user_id=actor and role='coordinator')) then raise exception 'authorization_failure';end if;
 if a.revision is distinct from expected then raise exception 'stale_revision';end if;
 if target is null or consumed_ml is null or consumed_ml<0 or not ((a.state='reserved' and target='acknowledged') or (a.state='acknowledged' and target='underway') or (a.state='underway' and target='completed') or (a.state in('reserved','acknowledged','underway') and target='cancelled')) then raise exception 'invalid_transition';end if;
 if target in ('completed','cancelled') then
   if nullif(trim(note),'') is null then raise exception 'missing_inputs';end if;
   select * into lot from public.stock_reservations where organization_id=org and incident_id=incident and assignment_id=assignment and active for update;
   if consumed_ml>coalesce(lot.reserved_ml-lot.consumed_ml,0) then raise exception 'insufficient_stock';end if;
   if lot.lot_id is not null then
    update public.stock_lots set physical_ml=physical_ml-consumed_ml where organization_id=org and incident_id=incident and id=lot.lot_id;
    update public.stock_reservations set active=false,consumed_ml=lot.consumed_ml+update_assignment.consumed_ml where organization_id=org and incident_id=incident and assignment_id=assignment and lot_id=lot.lot_id;
   end if;
   update public.resource_reservations set active=false where organization_id=org and incident_id=incident and assignment_id=assignment;
 elsif consumed_ml<>0 then raise exception 'invalid_transition';end if;
 update public.assignments set state=target,revision=revision+1,outcome=note where organization_id=org and incident_id=incident and id=assignment;
 rev:=setu_private.bump(org,incident,actor,'assignment_'||target,assignment);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('assignment_revision',expected+1,'incident_revision',rev,'state',target));
end $$;
revoke all on function public.update_assignment(uuid,uuid,uuid,bigint,text,text,bigint,uuid) from public,anon;
grant execute on function public.update_assignment(uuid,uuid,uuid,bigint,text,text,bigint,uuid) to authenticated;
commit;
