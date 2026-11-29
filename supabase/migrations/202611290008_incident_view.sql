begin;
create function public.get_operational_state(org uuid,incident uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
  'id',i.id,'organization_id',i.organization_id,'title',i.title,'timezone',i.timezone,'mode',i.mode,'revision',i.revision,
  'reports',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'received',r.received_at,'description',r.description,'review',e.record->>'review') order by r.received_at desc) from public.field_reports r left join public.evidence e on (e.organization_id,e.incident_id,e.id)=(r.organization_id,r.incident_id,r.id) where (r.organization_id,r.incident_id)=(i.organization_id,i.id)),'[]'),
  'restrictions',coalesce((select jsonb_agg(to_jsonb(a)) from public.asset_restrictions a where (a.organization_id,a.incident_id)=(i.organization_id,i.id)),'[]'),
  'input',(select p.snapshot->'planner' from public.planning_inputs p where (p.organization_id,p.incident_id,p.input_revision)=(i.organization_id,i.id,i.revision)),
  'prepared',exists(select from public.planning_inputs p where(p.organization_id,p.incident_id)=(i.organization_id,i.id)),
  'job',(select jsonb_build_object('id',j.id,'status',j.status,'attempts',j.attempts,'revision',j.input_revision) from public.solve_jobs j where (j.organization_id,j.incident_id)=(i.organization_id,i.id) order by j.due_at desc,j.id desc limit 1),
  'run',(select jsonb_build_object('id',r.id,'revision',j.input_revision,'input_hash',r.input_hash,'result',r.result,'assumptions',r.snapshot->'planner'->'assumptions','clock',r.snapshot->'planning_clock') from public.solve_runs r join public.solve_jobs j on (j.organization_id,j.incident_id,j.id)=(r.organization_id,r.incident_id,r.job_id) where (r.organization_id,r.incident_id)=(i.organization_id,i.id) order by j.due_at desc,r.id desc limit 1),
  'assignments',coalesce((select jsonb_agg(to_jsonb(a) order by a.id) from public.assignments a where (a.organization_id,a.incident_id)=(i.organization_id,i.id)),'[]'),
  'observations',coalesce((select jsonb_agg(to_jsonb(o) order by o.received_at) from public.policy_observations o where (o.organization_id,o.incident_id)=(i.organization_id,i.id)),'[]'),
  'stock',coalesce((select jsonb_agg(jsonb_build_object('lot',l.id,'physical_ml',l.physical_ml,'reserved_ml',coalesce((select sum(s.reserved_ml-s.consumed_ml) from public.stock_reservations s where(s.organization_id,s.incident_id,s.lot_id)=(l.organization_id,l.incident_id,l.id) and s.active),0))) from public.stock_lots l where (l.organization_id,l.incident_id)=(i.organization_id,i.id)),'[]')
 ) from public.incidents i where i.organization_id=org and i.id=incident
$$;
revoke all on function public.get_operational_state(uuid,uuid) from public,anon;
grant execute on function public.get_operational_state(uuid,uuid) to authenticated;
commit;
