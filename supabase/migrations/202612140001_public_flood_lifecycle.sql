begin;
create or replace function public.public_demo(token uuid,command text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare d setu_private.public_demos; result jsonb; proc record; pairs text; doc jsonb; fresh boolean:=false; p_revision bigint;
begin
 if token is null or octet_length(args::text)>12000 then raise exception 'Invalid demo request';end if;
 perform pg_advisory_xact_lock(13495244);
 select * into d from setu_private.public_demos where digest=extensions.digest(token::text,'sha256') for update;
 if not found then
   perform setu_private.cleanup_public_demos();
   if command<>'start' then raise exception 'Start a new demo session';end if;
   if (select count(*) from setu_private.public_demos)>200 then raise exception 'Demo capacity reached. Use the recording and retry later.';end if;
   d.actor:=gen_random_uuid();d.org:=gen_random_uuid();
   insert into auth.users(id,aud,role,is_anonymous,created_at,updated_at) values(d.actor,'authenticated','authenticated',true,now(),now());
   insert into public.organizations values(d.org,'Public SETU exercise');
   insert into public.memberships values(d.org,d.actor,'coordinator');
   insert into public.ingestion_scopes values('setu_demo_host_solver',d.org);
   insert into setu_private.public_demos(digest,actor,org) values(extensions.digest(token::text,'sha256'),d.actor,d.org) returning * into d;
   fresh:=true;
 end if;
 if d.expires<now() then raise exception 'Demo session expired. Start a new session.';end if;
 perform set_config('request.jwt.claim.sub',d.actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',d.actor,'role','authenticated')::text,true);
 if command in ('start','reset') then
   if command='reset' then
     if d.resets>=2 then raise exception 'Reset limit reached for this session';end if;
     update setu_private.public_demos set resets=resets+1 where digest=d.digest;
   elsif not fresh then return jsonb_build_object('incident',d.incident,'org',d.org,'role',(select m.role from public.memberships m where (m.organization_id,m.user_id)=(d.org,d.actor)));end if;
   update public.memberships set role='coordinator' where organization_id=d.org and user_id=d.actor;
   select document into doc from setu_private.public_demo_template;
   result:=public.import_corridor(d.org,gen_random_uuid(),doc,true);
   perform public.submit_observation(d.org,(result->>'id')::uuid,gen_random_uuid(),'Crossing appears clear from the depot; unverified exercise observation',null,null,null,null,null,null);
   perform public.submit_observation(d.org,(result->>'id')::uuid,gen_random_uuid(),'Another observer reports water across the crossing; conflicting exercise observation',null,null,null,null,null,null);
   update setu_private.public_demos set incident=(result->>'id')::uuid where digest=d.digest;
   return jsonb_build_object('incident',result->>'id','org',d.org);
 end if;
 if command='role' then
   if args->>'role' not in ('coordinator','field') then raise exception 'Invalid demo role';end if;
   update public.memberships set role=args->>'role' where organization_id=d.org and user_id=d.actor;
   return jsonb_build_object('role',args->>'role');
 end if;
 if command='set_crossing' then
   perform setu_private.authorize(d.org,array['coordinator']);
   if args->>'condition' is null or args->>'condition' not in ('clear','uncertain') then raise exception 'Unsupported condition';end if;
   if not exists(select from public.evidence e where (e.organization_id,e.incident_id,e.id)=(d.org,d.incident,(args->>'evidence')::uuid) and e.record->>'review'='accepted') then raise exception 'Select commander-accepted evidence';end if;
   if exists(select from public.assignments a where (a.organization_id,a.incident_id)=(d.org,d.incident)) then raise exception 'Commitments already exist';end if;
   if not exists(select from public.incidents i where (i.organization_id,i.id,i.revision)=(d.org,d.incident,(args->>'expected')::bigint) and i.after_action is null) then raise exception 'stale_revision';end if;
   if d.writes>=100 then raise exception 'Demo request limit reached';end if;
   select p.snapshot into doc from public.planning_inputs p where (p.organization_id,p.incident_id)=(d.org,d.incident) order by input_revision desc limit 1;
   select setu_private.bump(d.org,d.incident,d.actor,'exercise_crossing_condition',(args->>'evidence')::uuid) into p_revision;
   if args->>'condition'='clear' then
     doc:=jsonb_set(doc,'{planner,worlds}',jsonb_build_array(doc#>'{planner,worlds,0}'));
   else
     doc:=jsonb_set(doc,'{planner,worlds}',jsonb_build_array(doc#>'{planner,worlds,0}',jsonb_build_object('id','blocked','closures','[["cross",0,600]]'::jsonb,'outcomes','["blocked"]'::jsonb)));
   end if;
   insert into public.planning_inputs values(d.org,d.incident,p_revision,doc||jsonb_build_object('input_revision',p_revision,'crossing_condition',args->>'condition','condition_evidence',args->>'evidence'));
   update setu_private.public_demos set writes=writes+1 where digest=d.digest;
   return jsonb_build_object('revision',p_revision);
 end if;
 if command='get_recovery' then
 return (select jsonb_build_object('revision',i.revision,'after_action',i.after_action,'tasks',coalesce((select jsonb_agg(to_jsonb(t)) from public.recovery_tasks t where (t.organization_id,t.incident_id)=(d.org,d.incident)),'[]')) from public.incidents i where (i.organization_id,i.id)=(d.org,d.incident));
 end if;
 if command not in ('get_operational_state','submit_observation','review_evidence','compare_objective','issue_demo_wake','approve_objective','record_observation','set_assignment_owner','update_assignment','report_assignment_progress','get_recovery','recovery_command','get_handover') then raise exception 'Demo operation unavailable';end if;
 if d.writes>=100 or (command='compare_objective' and d.solves>=6) then raise exception 'Demo request limit reached';end if;
 if command not in ('get_operational_state','get_recovery','get_handover') then
 update setu_private.public_demos set writes=writes+1,solves=solves+case when command='compare_objective' then 1 else 0 end where digest=d.digest;
 end if;
 if args ? 'incident' and command in ('submit_observation','report_assignment_progress') and args->>'incident' is distinct from d.incident::text then raise exception 'stale_revision';end if;
 args:=args||jsonb_build_object('org',d.org,'incident',d.incident,'request',coalesce((args->>'request')::uuid,gen_random_uuid()));
 if command='set_assignment_owner' then args:=args||jsonb_build_object('field_user',d.actor);end if;
 if command='recovery_command' then args:=args||jsonb_build_object('owner_id',d.actor);end if;
 if command='compare_objective' then
 perform setu_private.authorize(d.org,array['coordinator']);
 insert into public.planning_inputs(organization_id,incident_id,input_revision,snapshot)
 select d.org,d.incident,i.revision,p.snapshot||jsonb_build_object('input_revision',i.revision)
 from public.incidents i cross join lateral(select snapshot from public.planning_inputs p where (p.organization_id,p.incident_id)=(d.org,d.incident) order by input_revision desc limit 1)p
 where (i.organization_id,i.id)=(d.org,d.incident) and i.revision=(args->>'expected')::bigint
 and not exists(select from public.assignments a where (a.organization_id,a.incident_id)=(d.org,d.incident))
 on conflict do nothing;
 end if;
 if command='compare_objective' and (args->>'objective'<>'water.leximax.v2' or (args->>'deadline')::int>600) then raise exception 'Unsupported demo solve';end if;
 select pr.oid,pr.proargnames,pr.proargtypes into strict proc from pg_proc pr join pg_namespace ns on ns.oid=pr.pronamespace where ns.nspname='public' and pr.proname=command;
 select string_agg(case when typ::regtype::text='text[]' then format('%I := ARRAY(select jsonb_array_elements_text(%L::jsonb))',name,(args->name)::text) else format('%I := %L::%s',name,case when typ::regtype::text='jsonb' then (args->name)::text else args->>name end,typ::regtype) end,',')
 into pairs from unnest(proc.proargnames,proc.proargtypes::oid[]) as a(name,typ) where args?name;
 execute format('select to_jsonb(public.%I(%s))',command,pairs) into result;
 return result;
end $$;
notify pgrst,'reload schema';
commit;
