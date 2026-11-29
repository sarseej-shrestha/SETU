begin;
create extension if not exists postgis with schema extensions;
create extension if not exists btree_gist with schema extensions;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0)
);
create table public.memberships (
  organization_id uuid not null references public.organizations,
  user_id uuid not null references auth.users,
  role text not null check (role in ('coordinator','field','viewer')),
  primary key (organization_id,user_id)
);
create index memberships_user on public.memberships(user_id,organization_id);

create table public.incidents (
  organization_id uuid not null references public.organizations,
  id uuid not null default gen_random_uuid(),
  revision bigint not null default 1 check (revision > 0),
  title text not null check (length(trim(title)) between 1 and 200),
  timezone text not null,
  mode text not null check (mode in ('live','historical','exercise')),
  created_at timestamptz not null default now(),
  primary key (organization_id,id)
);
create table public.incident_revisions (
  organization_id uuid not null, incident_id uuid not null, revision bigint not null,
  recorded_at timestamptz not null default now(), reason text not null,
  primary key (organization_id,incident_id,revision),
  foreign key (organization_id,incident_id) references public.incidents
);
create table public.field_reports (
  organization_id uuid not null, incident_id uuid not null, id uuid not null default gen_random_uuid(),
  author_id uuid not null references auth.users, received_at timestamptz not null default now(),
  observed_at timestamptz, description text not null check (length(trim(description)) between 1 and 8000),
  primary key (organization_id,incident_id,id),
  foreign key (organization_id,incident_id) references public.incidents
);
create table public.audit_events (
  organization_id uuid not null, incident_id uuid not null, id uuid not null default gen_random_uuid(),
  actor_id uuid references auth.users, event_type text not null, subject_id uuid not null,
  occurred_at timestamptz not null default now(), primary key (organization_id,incident_id,id),
  foreign key (organization_id,incident_id) references public.incidents
);
create table public.idempotency_requests (
  organization_id uuid not null references public.organizations,
  actor_id uuid not null references auth.users, request_id uuid not null,
  payload_hash bytea not null, receipt jsonb not null,
  primary key (organization_id,actor_id,request_id)
);
create table public.region_versions (
  organization_id uuid not null references public.organizations, id uuid not null default gen_random_uuid(),
  manifest jsonb not null, checksum text not null check (checksum ~ '^[0-9a-f]{64}$'),
  primary key (organization_id,id), unique (organization_id,checksum)
);
create table public.evidence (
  organization_id uuid not null, incident_id uuid not null, id uuid not null,
  source text not null, source_revision text not null, payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  received_at timestamptz not null, record jsonb not null, footprint extensions.geometry(Polygon,4326),
  primary key (organization_id,incident_id,id), unique(organization_id,incident_id,source,source_revision),
  foreign key (organization_id,incident_id) references public.incidents
);
create index evidence_area on public.evidence using gist(footprint);
create table public.evidence_reviews (
  organization_id uuid not null, incident_id uuid not null, evidence_id uuid not null,
  revision bigint not null, reviewer uuid not null references auth.users, decision text not null check(decision in ('accepted','rejected')),
  reason text not null, reviewed_at timestamptz not null default now(),
  primary key (organization_id,incident_id,evidence_id,revision),
  foreign key (organization_id,incident_id,evidence_id) references public.evidence
);
create table public.asset_restrictions (
  organization_id uuid not null, incident_id uuid not null,id uuid not null, edge_id uuid not null,
  evidence_id uuid not null,effective tstzrange not null check(not isempty(effective)),reason text not null,
  primary key(organization_id,incident_id,id),foreign key(organization_id,incident_id,evidence_id) references public.evidence
);
create table public.resources (
  organization_id uuid not null,incident_id uuid not null,id uuid not null,record jsonb not null,
  primary key(organization_id,incident_id,id),foreign key(organization_id,incident_id) references public.incidents
);
create table public.stock_lots (
  organization_id uuid not null,incident_id uuid not null,id uuid not null,physical_ml bigint not null check(physical_ml>=0),
  primary key(organization_id,incident_id,id),foreign key(organization_id,incident_id) references public.incidents
);
create table public.solve_jobs (
  organization_id uuid not null,incident_id uuid not null,id uuid not null default gen_random_uuid(),
  input_revision bigint not null, snapshot jsonb not null, correlation_id uuid not null, due_at timestamptz not null default now(),
  status text not null check(status in ('queued','leased','complete','dead')), attempts int not null default 0,
  lease_owner text,lease_token uuid,lease_expires timestamptz,
  primary key(organization_id,incident_id,id),foreign key(organization_id,incident_id,input_revision) references public.incident_revisions
);
create index solve_jobs_due on public.solve_jobs(status,due_at);
create table public.solve_runs (
  organization_id uuid not null,incident_id uuid not null,id uuid not null default gen_random_uuid(),
  job_id uuid not null,snapshot jsonb not null,input_hash text not null,result jsonb not null,
  primary key(organization_id,incident_id,id),unique(organization_id,incident_id,job_id),
  foreign key(organization_id,incident_id,job_id) references public.solve_jobs
);
create table public.assignments (
  organization_id uuid not null,incident_id uuid not null,id uuid not null default gen_random_uuid(),
  run_id uuid not null,policy_hash text not null,resource_id uuid not null,state text not null check(state in ('reserved','acknowledged','underway','completed','cancelled')),revision bigint not null default 1,
  primary key(organization_id,incident_id,id),unique(organization_id,incident_id,id,resource_id),
  foreign key(organization_id,incident_id,run_id) references public.solve_runs,
  foreign key(organization_id,incident_id,resource_id) references public.resources
);
create table public.resource_reservations (
  organization_id uuid not null,incident_id uuid not null,assignment_id uuid not null,resource_id uuid not null,
  interval tstzrange not null check(not isempty(interval) and lower_inc(interval) and not upper_inc(interval) and not upper_inf(interval)),
  active boolean not null default true,
  foreign key(organization_id,incident_id,assignment_id,resource_id) references public.assignments(organization_id,incident_id,id,resource_id),
  exclude using gist(organization_id with =,resource_id with =,interval with &&) where(active)
);
create table public.stock_reservations (
  organization_id uuid not null,incident_id uuid not null,assignment_id uuid not null,lot_id uuid not null,
  reserved_ml bigint not null check(reserved_ml>0), consumed_ml bigint not null default 0 check(consumed_ml between 0 and reserved_ml),
  active boolean not null default true,primary key(organization_id,incident_id,assignment_id,lot_id),
  foreign key(organization_id,incident_id,assignment_id) references public.assignments,
  foreign key(organization_id,incident_id,lot_id) references public.stock_lots
);

alter table public.memberships enable row level security;
revoke all on public.memberships from public,anon,authenticated;
grant select on public.memberships to authenticated;
create policy memberships_self on public.memberships for select to authenticated using(user_id=(select auth.uid()));
do $$
declare
  relation text;
  scope_key text;
begin
  foreach relation in array array['organizations','incidents','incident_revisions','field_reports','audit_events','idempotency_requests','region_versions','evidence','evidence_reviews','asset_restrictions','resources','stock_lots','solve_jobs','solve_runs','assignments','resource_reservations','stock_reservations'] loop
    execute format('alter table public.%I enable row level security',relation);
    execute format('revoke all on public.%I from public,anon,authenticated',relation);
    if relation = 'idempotency_requests' then continue; end if;
    execute format('grant select on public.%I to authenticated',relation);
    scope_key := case when relation='organizations' then 'id' else 'organization_id' end;
    execute format('create policy tenant_read on public.%I for select to authenticated using (%I in (select m.organization_id from public.memberships m where m.user_id=(select auth.uid())))',relation,scope_key);
  end loop;
end $$;

create function public.create_incident(org uuid, request uuid, title text, timezone text, mode text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid(); receipt jsonb; previous bytea; digest bytea;
  new_id uuid := gen_random_uuid();
begin
  if not exists(select from public.memberships where organization_id=org and user_id=actor and role='coordinator' for share) then
    raise exception 'authorization_failure' using errcode='42501';
  end if;
  if request is null then raise exception 'missing_inputs'; end if;
  digest := extensions.digest(jsonb_build_array('create_incident',title,timezone,mode)::text,'sha256');
  perform pg_advisory_xact_lock(hashtextextended(org::text || actor::text || request::text,0));
  select i.payload_hash,i.receipt into previous,receipt from public.idempotency_requests i
    where i.organization_id=org and i.actor_id=actor and i.request_id=request;
  if found then
    if previous<>digest then raise exception 'payload_mismatch'; end if;
    return receipt;
  end if;
  if not exists(select from pg_catalog.pg_timezone_names z where z.name=timezone) then raise exception 'invalid_timezone'; end if;
  insert into public.incidents(organization_id,id,title,timezone,mode) values(org,new_id,trim(title),timezone,mode);
  insert into public.incident_revisions values(org,new_id,1,now(),'created');
  insert into public.audit_events(organization_id,incident_id,actor_id,event_type,subject_id) values(org,new_id,actor,'created',new_id);
  receipt := jsonb_build_object('id',new_id,'revision',1);
  insert into public.idempotency_requests values(org,actor,request,digest,receipt);
  return receipt;
end $$;
revoke all on function public.create_incident(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.create_incident(uuid,uuid,text,text,text) to authenticated;
commit;
