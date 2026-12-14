begin;
create table setu_private.public_demos (
 digest bytea primary key, actor uuid not null, org uuid not null, incident uuid,
 expires timestamptz not null default now()+interval '2 hours',
 writes int not null default 0, solves int not null default 0, resets int not null default 0
);
revoke all on setu_private.public_demos from public,anon,authenticated;
create function setu_private.cleanup_public_demos() returns int language plpgsql security definer set search_path='' as $$
declare d record;t record;pass int;n int:=0;
begin
 for d in select * from setu_private.public_demos where expires<now() order by expires limit 10 loop
  for pass in 1..30 loop
   for t in select table_schema,table_name from information_schema.columns where column_name='organization_id' and table_schema in ('public','setu_private') loop
    begin execute format('delete from %I.%I where organization_id=$1',t.table_schema,t.table_name) using d.org;
    exception when foreign_key_violation then null;end;
   end loop;
  end loop;
  delete from public.organizations where id=d.org;
  delete from auth.users where id=d.actor;
  delete from setu_private.public_demos where digest=d.digest;n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function setu_private.cleanup_public_demos() from public,anon,authenticated;

create function public.public_demo(token uuid,command text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare d setu_private.public_demos; result jsonb; proc record; pairs text; doc jsonb; fresh boolean:=false;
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
   elsif not fresh then return jsonb_build_object('incident',d.incident,'org',d.org);end if;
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
 if command='get_recovery' then
 return (select jsonb_build_object('revision',i.revision,'after_action',i.after_action,'tasks',coalesce((select jsonb_agg(to_jsonb(t)) from public.recovery_tasks t where (t.organization_id,t.incident_id)=(d.org,d.incident)),'[]')) from public.incidents i where (i.organization_id,i.id)=(d.org,d.incident));
 end if;
 if command not in ('get_operational_state','submit_observation','review_evidence','compare_objective','issue_demo_wake','approve_objective','record_observation','set_assignment_owner','update_assignment','report_assignment_progress','get_recovery','recovery_command','get_handover') then raise exception 'Demo operation unavailable';end if;
 if d.writes>=100 or (command='compare_objective' and d.solves>=6) then raise exception 'Demo request limit reached';end if;
 if command not in ('get_operational_state','get_recovery','get_handover') then
 update setu_private.public_demos set writes=writes+1,solves=solves+case when command='compare_objective' then 1 else 0 end where digest=d.digest;
 end if;
 args:=args||jsonb_build_object('org',d.org,'incident',d.incident,'request',gen_random_uuid());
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
create table setu_private.public_demo_template(document jsonb not null);
insert into setu_private.public_demo_template values ($scenario${"version": "corridor.v1", "title": "Melamchi mobile water exercise", "timezone": "Asia/Kathmandu", "locations": [{"id": "2214345267", "lon": 85.5759959, "lat": 27.8295705}, {"id": "2214345262", "lon": 85.5753807, "lat": 27.82913}, {"id": "3477664461", "lon": 85.5750819, "lat": 27.8289912}], "legs": [{"from": "2214345267", "to": "2214345262", "travel_s": 38}, {"from": "2214345262", "to": "3477664461", "travel_s": 40}], "crews": [{"id": "carrier", "start": "2214345267", "payload_ml": 6000, "available_s": 0, "duty": "deliver"}, {"id": "scout", "start": "2214345267", "payload_ml": 0, "available_s": 0, "duty": "observe"}], "stock_ml": 10000, "pack_ml": 10000, "small_pack_ml": 5000, "people": 35, "demand_ml_person_h": 500, "staffed_ml_h": 20000, "horizon_s": 600, "deadline_s": 300, "coverage_bp": 10000, "possible_closure_s": 600, "observation": "accurate", "inspection_s": 60, "setup_s": 20, "sources": {"geography": {"status": "sourced estimate", "basis": "OpenStreetMap contributors ODbL 1.0, 61478675/0/2214345267 and 61478675/1/2214345262; https://api.openstreetmap.org/api/0.6/map?bbox=85.568,27.827,85.578,27.837", "as_of": "2026-11-29T00:00:00Z"}, "travel": {"status": "exercise assumption", "basis": "Scripted motor travel times; safe waiting assumed at all three nodes.", "as_of": "2026-12-12T00:00:00Z"}, "stock": {"status": "exercise assumption", "basis": "Tabletop lot; two explicitly permitted sealed loads.", "as_of": "2026-12-12T00:00:00Z"}, "demand": {"status": "exercise assumption", "basis": "Exercise reception group and rate; no surveyed needs.", "as_of": "2026-12-12T00:00:00Z"}, "staffing": {"status": "exercise assumption", "basis": "Assumed point capacity and operating interval.", "as_of": "2026-12-12T00:00:00Z"}, "crews": {"status": "exercise assumption", "basis": "Exercise roster: departure nodes, payloads and availability confirmed only in script.", "as_of": "2026-12-12T00:00:00Z"}, "restriction": {"status": "exercise assumption", "basis": "Possible closure on second directed segment for the exercise horizon.", "as_of": "2026-12-12T00:00:00Z"}, "observation": {"status": "exercise assumption", "basis": "Scripted observer distinguishes clear and blocked; no field validation.", "as_of": "2026-12-12T00:00:00Z"}}}$scenario$::jsonb);
revoke all on setu_private.public_demo_template from public,anon,authenticated;
revoke all on function public.public_demo(uuid,text,jsonb) from public;
grant execute on function public.public_demo(uuid,text,jsonb) to anon;
notify pgrst,'reload schema';
commit;
