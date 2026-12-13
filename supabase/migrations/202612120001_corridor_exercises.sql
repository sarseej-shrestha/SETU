begin;
-- Fixed topology: depot -> inspection node -> service entrance. Nothing in
-- the uploaded document grants resource identities, tenant access or live mode.
create function setu_private.corridor_int(doc jsonb,k text,lo integer,hi integer)
returns integer language plpgsql immutable set search_path='' as $$
declare n int;
begin
 if jsonb_typeof(doc->k) is distinct from 'number' or doc->>k !~ '^[0-9]{1,8}$' then raise exception 'Enter a whole number for %',k;end if;
 n:=(doc->>k)::int;
 if n not between lo and hi then raise exception '% must be between % and %',k,lo,hi;end if;
 return n;
end $$;
create function setu_private.compile_corridor(d jsonb) returns jsonb
language plpgsql stable set search_path='' as $$
declare k text; v jsonb; notes jsonb:='[]'; ids text[]:='{}'; points extensions.geography[]:='{}'; n jsonb;
 e jsonb; paths jsonb; edges jsonb:='[]'; crews jsonb:='[]'; actions jsonb; worlds jsonb; unclear boolean; moment timestamptz;
 h int; deadline int; target int; stock int; pack int; small int; pop int; rate int; throughput int; closure int; duration int;
 inspect int; setup int; cid text; names text[]:='{}'; ix int:=0;
begin
 if d->>'version' is distinct from 'corridor.v1' or octet_length(d::text)>20000 then raise exception 'Expected corridor.v1 exercise document under 20 kB';end if;
 if length(trim(coalesce(d->>'title',''))) not between 3 and 100 or not exists(select from pg_catalog.pg_timezone_names z where z.name=d->>'timezone') then raise exception 'Supply a title and a valid IANA timezone';end if;
 foreach k in array array['geography','travel','stock','demand','staffing','crews','restriction','observation'] loop
   v:=d->'sources'->k;
   if coalesce(v->>'status','unknown') not in ('exercise assumption','operator confirmed','measured','sourced estimate')
     or length(trim(coalesce(v->>'basis',''))) not between 3 and 200 or coalesce(v->>'as_of','') !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$'
     then raise exception 'Provide status, dated UTC timestamp and basis for %',k;end if;
   moment:=(v->>'as_of')::timestamptz;
   if moment>now() then raise exception 'Future source timestamp for %',k;end if;
   notes:=notes||jsonb_build_array(format('%s — %s, as of %s: %s',k,v->>'status',v->>'as_of',v->>'basis'));
 end loop;
 if jsonb_typeof(d->'locations') is distinct from 'array' or jsonb_array_length(d->'locations')<>3 then raise exception 'Expected three ordered locations: depot, observation point, water entrance';end if;
 for n in select value from jsonb_array_elements(d->'locations') loop
   if coalesce(n->>'id','') !~ '^[A-Za-z0-9_-]{1,48}$' or n->>'id'=any(ids) or jsonb_typeof(n->'lon') is distinct from 'number' or jsonb_typeof(n->'lat') is distinct from 'number'
      or (n->>'lon')::numeric not between -180 and 180 or (n->>'lat')::numeric not between -90 and 90 then raise exception 'Locations need unique IDs and valid longitude / latitude';end if;
   ids:=array_append(ids,n->>'id');points:=array_append(points,extensions.st_setsrid(extensions.st_makepoint((n->>'lon')::float8,(n->>'lat')::float8),4326)::extensions.geography);
 end loop;
 if extensions.st_distance(points[1],points[3])<1 then raise exception 'Depot and entrance coincide';end if;
 if jsonb_typeof(d->'legs') is distinct from 'array' or jsonb_array_length(d->'legs')<>2 then raise exception 'Exactly two directed road legs required';end if;
 for e in select value from jsonb_array_elements(d->'legs') loop
   ix:=ix+1;
   if e->>'from' is distinct from ids[ix] or e->>'to' is distinct from ids[ix+1] or extensions.st_distance(points[ix],points[ix+1]) not between 1 and 10000 then raise exception 'Disconnected or out-of-range leg % (1 m to 10 km per leg)',ix;end if;
   duration:=setu_private.corridor_int(e,'travel_s',1,14400);
   edges:=edges||jsonb_build_array(jsonb_build_object('id',case when ix=1 then 'approach' else 'cross' end,'start',ids[ix],'end',ids[ix+1],'mode','motor','seconds',duration,'closed','[]'::jsonb));
 end loop;
 paths:=jsonb_build_array(jsonb_build_object('origin',ids[1],'destination',ids[2],'paths','[["approach"]]'::jsonb),jsonb_build_object('origin',ids[1],'destination',ids[3],'paths','[["approach","cross"]]'::jsonb),jsonb_build_object('origin',ids[2],'destination',ids[3],'paths','[["cross"]]'::jsonb));
 h:=setu_private.corridor_int(d,'horizon_s',1,43200);deadline:=setu_private.corridor_int(d,'deadline_s',1,h);target:=setu_private.corridor_int(d,'coverage_bp',0,10000);
 stock:=setu_private.corridor_int(d,'stock_ml',0,50000000);pack:=setu_private.corridor_int(d,'pack_ml',1,50000000);small:=setu_private.corridor_int(d,'small_pack_ml',0,pack-1);
 pop:=setu_private.corridor_int(d,'people',1,5000);rate:=setu_private.corridor_int(d,'demand_ml_person_h',1,10000);throughput:=setu_private.corridor_int(d,'staffed_ml_h',0,50000000);
 closure:=setu_private.corridor_int(d,'possible_closure_s',0,h);inspect:=setu_private.corridor_int(d,'inspection_s',1,h);setup:=setu_private.corridor_int(d,'setup_s',1,h);
 if jsonb_typeof(d->'crews') is distinct from 'array' or jsonb_array_length(d->'crews') not between 1 and 2 then raise exception 'Import one or two exercise crews';end if;
 for v in select value from jsonb_array_elements(d->'crews') loop
   cid:=v->>'id';
   if coalesce(cid,'') !~ '^[A-Za-z0-9_-]{1,32}$' or cid=any(names) or not coalesce(v->>'start'=any(ids),false)
      or coalesce(v->>'duty','') not in ('deliver','observe','both') then raise exception 'Check crew ID, unique binding, start node and duty';end if;
   names:=array_append(names,cid);
   crews:=crews||jsonb_build_array(jsonb_build_object('id',cid,'mode','motor','node',v->>'start','payload_ml',setu_private.corridor_int(v,'payload_ml',0,50000000),'available_s',setu_private.corridor_int(v,'available_s',0,43200),
     'capabilities',case when v->>'duty'='both' then '["deliver","observe"]'::jsonb else jsonb_build_array(v->>'duty') end));
 end loop;
 if coalesce(d->>'observation','') not in ('accurate','inconclusive possible','conflicting or unavailable') then raise exception 'Choose an observation model';end if;
 unclear:=d->>'observation'='conflicting or unavailable';
 worlds:=jsonb_build_array(jsonb_build_object('id','clear','closures','[]'::jsonb,'outcomes',case when unclear then '["unknown"]'::jsonb when d->>'observation'='accurate' then '["clear"]'::jsonb else '["clear","unknown"]'::jsonb end),
   jsonb_build_object('id','blocked','closures',case when closure>0 then jsonb_build_array(jsonb_build_array('cross',0,closure)) else '[]'::jsonb end,'outcomes',case when unclear then '["unknown"]'::jsonb when d->>'observation'='accurate' then '["blocked"]'::jsonb else '["blocked","unknown"]'::jsonb end));
 if closure=0 then worlds:=jsonb_build_array(worlds->0); end if;
 actions:=jsonb_build_array(jsonb_build_object('id','water','kind','respond','target_node',ids[3],'target','group','required','deliver','duration_s',setup,'load_ml',pack,'alternate_loads_ml',case when small=0 then '[]'::jsonb else jsonb_build_array(small) end,'cost',3),
   jsonb_build_object('id','inspect','kind','inspect','target_node',ids[2],'target','crossing','required','observe','duration_s',inspect,'load_ml',0,'cost',1));
 return jsonb_build_object('version','water-plan.v1','district','imported-corridor.v1','depot',ids[1],'crews',crews,'actions',actions,'worlds',worlds,'edges',edges,'routes',paths,'access_groups','[["cross"]]'::jsonb,'safe_wait',to_jsonb(ids),
   'stock_ml',stock,'horizon_s',h,'deadline_s',deadline,'coverage_basis_points',target,'assumptions',notes||jsonb_build_array('Exercise: safe waiting at all three nodes; one disjoint group reachable at a continuously staffed site; initially empty site. Water costs 3 and inspection 1 illustrative units. Sensitivity varies one input by 25% (exercise design).'),
   'services',jsonb_build_array(jsonb_build_object('origin','group','people',pop,'rate_ml_h',rate,'throughput_ml_h',throughput,'initial_ml',0,'reachable',jsonb_build_array(jsonb_build_array(0,h)))));
end $$;
create function public.preview_corridor(org uuid,document jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
begin perform setu_private.authorize(org,array['coordinator']);return setu_private.compile_corridor(document);end $$;
create function public.import_corridor(org uuid,request uuid,document jsonb,confirmed boolean,incident uuid default null,expected bigint default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=setu_private.authorize(org,array['coordinator']);payload jsonb:=jsonb_build_array('corridor.v1',document,incident,expected,confirmed);
 receipt jsonb; plan jsonb; t timestamptz:=clock_timestamp(); rev bigint; target_id uuid:=incident; lot uuid; rid uuid; bindings jsonb:='{}';c jsonb;engine text;prior jsonb;
begin
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if confirmed is not true then raise exception 'Review dated sources and confirm exercise assumptions';end if;
 plan:=setu_private.compile_corridor(document);
 select engine_revision into strict engine from setu_private.exercise_templates where name='robert.v1';
 if incident is null then
   receipt:=public.create_incident(org,gen_random_uuid(),document->>'title',document->>'timezone','exercise');target_id:=(receipt->>'id')::uuid;
   lot:=gen_random_uuid();insert into public.stock_lots values(org,target_id,lot,(plan->>'stock_ml')::int);
 else
   if not exists(select from public.incidents i where (i.organization_id,i.id,i.revision)=(org,incident,expected) and i.mode='exercise' and i.after_action is null for update) then raise exception 'stale_revision';end if;
   select p.snapshot into prior from public.planning_inputs p where (p.organization_id,p.incident_id)=(org,incident) order by p.input_revision desc limit 1;
   if prior->>'region_package' is distinct from 'corridor.v1' or prior->'setup'->'crews' is distinct from document->'crews' or prior->'setup'->'locations' is distinct from document->'locations' or prior->'setup'->'title' is distinct from document->'title' or prior->'setup'->'timezone' is distinct from document->'timezone' then raise exception 'Create a fresh exercise for changed locations, identity or roster';end if;
   if exists(select from public.assignments a where (a.organization_id,a.incident_id)=(org,incident)) then raise exception 'Existing assignments: preserve this exercise and import a fresh one';end if;
   bindings:=prior->'resource_bindings';lot:=(prior->>'lot_id')::uuid;
   update public.stock_lots l set physical_ml=(plan->>'stock_ml')::int where (l.organization_id,l.incident_id,l.id)=(org,incident,lot);
 end if;
 if incident is null then
   for c in select value from jsonb_array_elements(plan->'crews') loop
     rid:=gen_random_uuid();bindings:=bindings||jsonb_build_object(c->>'id',rid);
     insert into public.resources values(org,target_id,rid,jsonb_build_object('crew',c,'assignee',actor));
   end loop;
 end if;
 rev:=setu_private.bump(org,target_id,actor,'corridor_imported',target_id);
 insert into public.planning_inputs values(org,target_id,rev,jsonb_build_object('engine_revision',engine,'objective_version','water.v1','schema_version','water-plan.v1','planning_clock',t,'valid_until',t+interval '12 hours','planner',plan,'resource_bindings',bindings,'lot_id',lot,'input_revision',rev,'data_mode','exercise','region_package','corridor.v1','setup',document,'confirmed_at',t,'confirmed_by',actor));
 return setu_private.save(org,actor,request,payload,jsonb_build_object('id',target_id,'revision',rev));
end $$;
create function setu_private.check_corridor_freshness() returns trigger language plpgsql set search_path='' as $$
declare registered text;
begin
 if new.snapshot->>'region_package'='corridor.v1' and (new.snapshot->>'valid_until')::timestamptz<=clock_timestamp() then raise exception 'Exercise input confirmation expired; preview and confirm again';end if;
 -- Pin a new computation to the installed regional runtime. Never relabel
 -- an existing job, run, approval, assignment or prepared input.
 if new.snapshot->>'region_package' in ('robert.v1','corridor.v1') and new.snapshot->>'data_mode'='exercise' then
   select engine_revision into strict registered from setu_private.exercise_templates where name='robert.v1';
   if registered is distinct from new.snapshot->>'engine_revision' then
     new.snapshot:=new.snapshot||jsonb_build_object('prepared_engine_revision',new.snapshot->>'engine_revision','engine_revision',registered);
   end if;
 end if;
 return new;
end $$;
create trigger check_corridor_freshness before insert on public.solve_jobs for each row execute function setu_private.check_corridor_freshness();
revoke all on function setu_private.compile_corridor(jsonb),setu_private.corridor_int(jsonb,text,integer,integer),setu_private.check_corridor_freshness(),public.preview_corridor(uuid,jsonb),public.import_corridor(uuid,uuid,jsonb,boolean,uuid,bigint) from public,anon,authenticated;
grant execute on function public.preview_corridor(uuid,jsonb),public.import_corridor(uuid,uuid,jsonb,boolean,uuid,bigint) to authenticated;
create or replace function public.issue_demo_wake(org uuid, incident uuid, job uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=setu_private.authorize(org,array['coordinator']); ticket uuid:=gen_random_uuid();
begin
 if not exists(select from public.solve_jobs j join public.incidents i on (i.organization_id,i.id)=(j.organization_id,j.incident_id)
   where (j.organization_id,j.incident_id,j.id)=(org,incident,job) and i.mode='exercise' and j.input_revision=i.revision
   and j.status in ('queued','leased') and (j.snapshot->'planner'->>'district'='robert-exercise.v1' or j.snapshot->>'region_package'='corridor.v1')) then raise exception 'exercise_job_unavailable';end if;
 delete from setu_private.demo_wakes where expires<=now();
 insert into setu_private.demo_wakes values(extensions.digest(ticket::text,'sha256'),org,incident,job,actor_id,now()+interval '3 minutes')
 on conflict(organization_id,incident_id,job_id,actor) do update set digest=excluded.digest,expires=excluded.expires;
 return ticket;
end $$;
notify pgrst,'reload schema';
commit;
