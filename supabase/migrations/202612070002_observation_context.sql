begin;
create table public.observation_context(
 organization_id uuid not null,incident_id uuid not null, report_id uuid not null,place text,
 latitude numeric,longitude numeric,reference text,conflicts_with uuid,
 primary key(organization_id,incident_id,report_id),
 foreign key(organization_id,incident_id,report_id) references public.field_reports,
 foreign key(organization_id,incident_id,conflicts_with) references public.field_reports,
 check((latitude is null)=(longitude is null)),check(latitude between -90 and 90 and longitude between -180 and 180),
 check(length(place)<=180 and length(reference)<=500),check(report_id<>conflicts_with));
alter table public.observation_context enable row level security;
revoke all on public.observation_context from public,anon,authenticated;
grant select on public.observation_context to authenticated;
create policy observation_members on public.observation_context for select to authenticated using
 (organization_id in(select organization_id from public.memberships where user_id=(select auth.uid())));
create function public.submit_observation(org uuid,incident uuid,request uuid,description text,observed_at timestamptz,
 place text,latitude numeric,longitude numeric,reference text,conflicts_with uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=setu_private.authorize(org,array['field','coordinator']); p jsonb:=jsonb_build_array('observation.v1',incident,description,observed_at,place,latitude,longitude,reference,conflicts_with);r jsonb;
begin
 r:=setu_private.previous(org,actor,request,p);if r is not null then return r; end if;
 r:=public.submit_report(org,incident,gen_random_uuid(),description,observed_at);
 insert into public.observation_context(organization_id,incident_id,report_id,place,latitude,longitude,reference,conflicts_with) values(org,incident,(r->>'report_id')::uuid,nullif(trim(place),''),latitude,longitude,nullif(trim(reference),''),conflicts_with);
 return setu_private.save(org,actor,request,p,r);
end $$;
revoke all on function public.submit_observation(uuid,uuid,uuid,text,timestamptz,text,numeric,numeric,text,uuid) from public,anon;
grant execute on function public.submit_observation(uuid,uuid,uuid,text,timestamptz,text,numeric,numeric,text,uuid) to authenticated;
commit;
