-- Run after tenant setup and migrations, on the dedicated hosted exercise project.
-- Supply the login password using the provider's secret-management mechanism.
begin;
do $$
declare tenant constant uuid := 'd0779e1c-12bf-506d-8ab1-32235fc9c74c';
begin
 if not exists(select from public.organizations where id=tenant and name='SETU staging exercise')
 or exists(select from public.incidents where organization_id=tenant and mode<>'exercise')
 then raise exception 'Expected isolated SETU exercise tenant'; end if;
 if not exists(select from pg_roles where rolname='setu_demo_host_solver') then
   create role setu_demo_host_solver login nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
 end if;
 if exists(select from pg_roles where rolname='setu_demo_host_solver'
   and (rolsuper or rolcreaterole or rolcreatedb or rolbypassrls or rolreplication))
 or exists(select from pg_auth_members m join pg_roles r on r.oid=m.member where r.rolname='setu_demo_host_solver')
 or exists(select from public.ingestion_scopes where principal='setu_demo_host_solver' and organization_id<>tenant)
 then raise exception 'Unexpected planner privileges or scope'; end if;
 grant execute on function public.claim_demo_wake(uuid), public.finish_solve(uuid,uuid,uuid,uuid,jsonb) to setu_demo_host_solver;
 insert into public.ingestion_scopes values('setu_demo_host_solver',tenant) on conflict do nothing;
end $$;
commit;
