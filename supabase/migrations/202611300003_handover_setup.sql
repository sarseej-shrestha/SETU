begin;
create or replace function public.get_handover(org uuid,incident uuid,expected bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare doc jsonb;chosen jsonb;assumptions jsonb;input_hash text;
begin
 perform setu_private.authorize(org,array['coordinator','field','viewer']);
 select document into doc from public.handovers where organization_id=org and incident_id=incident and revision=expected;
 if found then return doc;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=expected for update) then raise exception 'stale_revision';end if;
 select p,r.snapshot->'planner'->'assumptions',r.input_hash into chosen,assumptions,input_hash from public.approved_policies a join public.solve_runs r on (r.organization_id,r.incident_id,r.id)=(a.organization_id,a.incident_id,a.run_id) cross join lateral jsonb_array_elements(r.result->'alternatives') p where a.organization_id=org and a.incident_id=incident and p->>'policy_hash'=a.policy_hash order by a.revision desc limit 1;
 if assumptions is null then
   select p.snapshot->'planner'->'assumptions' into assumptions from public.planning_inputs p
   where (p.organization_id,p.incident_id)=(org,incident) and p.input_revision<=expected and p.snapshot->>'region_package'='robert.v1'
   order by p.input_revision desc limit 1;
 end if;
 doc:=(public.get_operational_state(org,incident)-'run'-'job'-'input')||jsonb_build_object('version','handover.v1','captured_at',clock_timestamp(),'approved',chosen,'assumptions',assumptions,'input_hash',input_hash,
 'evidence',coalesce((select jsonb_agg(jsonb_build_object('id',id,'source',source,'revision',source_revision,'hash',payload_hash,'review',record->>'review') order by received_at,id) from public.evidence where organization_id=org and incident_id=incident),'[]'));
 insert into public.handovers(organization_id,incident_id,revision,document) values(org,incident,expected,doc) on conflict do nothing;
 select document into strict doc from public.handovers where organization_id=org and incident_id=incident and revision=expected;
 return doc;
end $$;
commit;
