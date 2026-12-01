-- Administrator only, after all migrations, on a dedicated staging project.
-- Pass the UUIDs of the isolated tenant and the two pre-created Auth users via psql -v.
\set ON_ERROR_STOP on
begin;
create temporary table stage_setup(org uuid, commander uuid, field_user uuid,check(commander<>field_user)) on commit drop;
insert into stage_setup values(:'org',:'commander',:'field_user');
do $$
declare p stage_setup;
begin
 select * into strict p from stage_setup;
 if not exists(select from auth.users where id=p.commander) or not exists(select from auth.users where id=p.field_user) then raise exception 'Create both staging Auth users first';end if;
 if exists(select from public.organizations where id=p.org and name<>'SETU staging exercise')
 or exists(select from public.incidents where organization_id=p.org and mode<>'exercise')
 then raise exception 'Use a dedicated exercise tenant';end if;
 if not exists(select from pg_roles where rolname='setu_stage_solver') then
   create role setu_stage_solver login nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
 end if;
 if not exists(select from pg_roles where rolname='setu_stage_ingestor') then
   create role setu_stage_ingestor login nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
 end if;
 if exists(select from pg_roles where rolname in ('setu_stage_solver','setu_stage_ingestor') and (rolsuper or rolcreaterole or rolcreatedb or rolbypassrls)) then raise exception 'Unexpected staging role privileges';end if;
 if exists(select from public.ingestion_scopes where principal in ('setu_stage_solver','setu_stage_ingestor') and organization_id<>p.org)
 or exists(select from public.memberships where user_id in (p.commander,p.field_user) and organization_id<>p.org) then raise exception 'Use isolated staging principals';end if;
 if exists(select from pg_auth_members m join pg_roles parent on parent.oid=m.roleid join pg_roles member on member.oid=m.member
 where (member.rolname='setu_stage_solver' and parent.rolname<>'setu_solver') or (member.rolname='setu_stage_ingestor' and parent.rolname<>'setu_ingestor')) then raise exception 'Unexpected staging role memberships';end if;
 -- INHERIT on these role memberships provides the narrow RPC/table grants without SET ROLE.
 grant setu_solver to setu_stage_solver with inherit true;
 grant setu_ingestor to setu_stage_ingestor with inherit true;
 insert into public.organizations values(p.org,'SETU staging exercise') on conflict do nothing;
 insert into public.memberships values(p.org,p.commander,'coordinator'),(p.org,p.field_user,'field') on conflict do nothing;
 if not exists(select from public.memberships where organization_id=p.org and user_id=p.commander and role='coordinator')
 or not exists(select from public.memberships where organization_id=p.org and user_id=p.field_user and role='field') then raise exception 'Staging membership role mismatch';end if;
 insert into public.ingestion_scopes values('setu_stage_solver',p.org),('setu_stage_ingestor',p.org) on conflict do nothing;
end $$;
commit;
