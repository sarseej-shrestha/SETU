begin;
create table public.approved_policies (
 organization_id uuid not null,incident_id uuid not null,revision bigint not null,
 run_id uuid not null,policy_hash text not null,actor uuid not null references auth.users,
 primary key(organization_id,incident_id,revision),
 foreign key(organization_id,incident_id,revision) references public.incident_revisions,
 foreign key(organization_id,incident_id,run_id) references public.solve_runs
);
-- The same transaction that stores an approval receipt records its selected policy,
-- including approvals consisting exclusively of waiting.
create or replace function setu_private.save(org uuid,actor uuid,request uuid,payload jsonb,result jsonb)
returns jsonb language plpgsql set search_path='' as $$
begin
 insert into public.idempotency_requests values(org,actor,request,extensions.digest(payload::text,'sha256'),result);
 if payload->>0='approve' then
 insert into public.approved_policies values(org,(payload->>1)::uuid,(result->>'revision')::bigint,(payload->>2)::uuid,payload->>3,actor);
 end if;
 return result;
end $$;
create table public.handovers (
 organization_id uuid not null,incident_id uuid not null,revision bigint not null,captured_at timestamptz not null default now(),document jsonb not null,
 primary key(organization_id,incident_id,revision),foreign key(organization_id,incident_id,revision) references public.incident_revisions
);
alter table public.approved_policies enable row level security;
alter table public.handovers enable row level security;
revoke all on public.approved_policies,public.handovers from public,anon,authenticated;
grant select on public.approved_policies,public.handovers to authenticated;
create policy approvals_member on public.approved_policies for select to authenticated using(organization_id in(select organization_id from public.memberships where user_id=(select auth.uid())));
create policy handovers_member on public.handovers for select to authenticated using(organization_id in(select organization_id from public.memberships where user_id=(select auth.uid())));
create function public.get_handover(org uuid,incident uuid,expected bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare doc jsonb;chosen jsonb;assumptions jsonb;input_hash text;
begin
 perform setu_private.authorize(org,array['coordinator','field','viewer']);
 select document into doc from public.handovers where organization_id=org and incident_id=incident and revision=expected;
 if found then return doc;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=expected for update) then raise exception 'stale_revision';end if;
 select p,r.snapshot->'planner'->'assumptions',r.input_hash into chosen,assumptions,input_hash from public.approved_policies a join public.solve_runs r on (r.organization_id,r.incident_id,r.id)=(a.organization_id,a.incident_id,a.run_id) cross join lateral jsonb_array_elements(r.result->'alternatives') p where a.organization_id=org and a.incident_id=incident and p->>'policy_hash'=a.policy_hash order by a.revision desc limit 1;
 doc:=(public.get_operational_state(org,incident)-'run'-'job'-'input')||jsonb_build_object('version','handover.v1','captured_at',clock_timestamp(),'approved',chosen,'assumptions',assumptions,'input_hash',input_hash,
 'evidence',coalesce((select jsonb_agg(jsonb_build_object('id',id,'source',source,'revision',source_revision,'hash',payload_hash,'review',record->>'review') order by received_at,id) from public.evidence where organization_id=org and incident_id=incident),'[]'));
 insert into public.handovers(organization_id,incident_id,revision,document) values(org,incident,expected,doc) on conflict do nothing;
 select document into strict doc from public.handovers where organization_id=org and incident_id=incident and revision=expected;
 return doc;
end $$;
revoke all on function public.get_handover(uuid,uuid,bigint) from public,anon;
grant execute on function public.get_handover(uuid,uuid,bigint) to authenticated;
commit;
