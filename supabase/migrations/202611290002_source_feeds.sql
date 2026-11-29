begin;
create role setu_ingestor nologin;
create table public.ingestion_scopes (
  principal name not null, organization_id uuid not null references public.organizations,
  primary key(principal,organization_id)
);
revoke all on public.ingestion_scopes from public,anon,authenticated;
grant select on public.ingestion_scopes to setu_ingestor;
alter table public.ingestion_scopes enable row level security;
create policy own_scope on public.ingestion_scopes to setu_ingestor using(principal=current_user);
create table public.source_health (
  organization_id uuid not null references public.organizations, feed text not null,
  last_attempt timestamptz not null, last_success timestamptz, failure text,
  primary key(organization_id,feed)
);
create table public.source_payloads (
  organization_id uuid not null references public.organizations, hash text not null,
  body bytea not null, first_received timestamptz not null default now(),
  primary key(organization_id,hash),check(hash=encode(extensions.digest(body,'sha256'),'hex'))
);
create table public.source_cache (
  organization_id uuid not null, url text not null, hash text not null,
  etag text, modified text, primary key(organization_id,url),
  foreign key(organization_id,hash) references public.source_payloads
);
create table public.source_items (
  organization_id uuid not null references public.organizations, feed text not null,
  item_key text not null, revision text not null, mode text not null check(mode in ('historical','live')),
  hash text not null, received_at timestamptz not null default now(), detail jsonb not null,
  primary key(organization_id,feed,item_key,revision),
  foreign key(organization_id,hash) references public.source_payloads
);
create index source_items_recent on public.source_items(organization_id,received_at desc);
do $$
declare relation text;
begin
  foreach relation in array array['source_health','source_payloads','source_cache','source_items'] loop
    execute format('alter table public.%I enable row level security',relation);
    execute format('revoke all on public.%I from public,anon,authenticated',relation);
    execute format('grant select,insert on public.%I to setu_ingestor',relation);
    execute format('create policy ingest_scope on public.%I to setu_ingestor using(organization_id in(select organization_id from public.ingestion_scopes where principal=current_user)) with check(organization_id in(select organization_id from public.ingestion_scopes where principal=current_user))',relation);
    if relation in ('source_health','source_cache') then
      execute format('grant update on public.%I to setu_ingestor',relation);
    end if;
    if relation in ('source_health','source_items') then
      execute format('grant select on public.%I to authenticated',relation);
      execute format('create policy member_read on public.%I for select to authenticated using(organization_id in(select organization_id from public.memberships where user_id=(select auth.uid())))',relation);
    end if;
  end loop;
end $$;
commit;
