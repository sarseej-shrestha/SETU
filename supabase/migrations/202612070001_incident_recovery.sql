begin;
alter table public.incidents add column after_action jsonb;

create function public.field_personnel(org uuid) returns table(id uuid,label text)
language plpgsql volatile security definer set search_path='' as $$
begin
 perform setu_private.authorize(org,array['coordinator']);
 return query select m.user_id,coalesce(nullif(u.raw_user_meta_data->>'display_name',''),u.email,m.user_id::text)
 from public.memberships m join auth.users u on u.id=m.user_id where m.organization_id=org and m.role='field' order by 2,1;
end $$;

create table public.recovery_tasks(
 organization_id uuid not null,incident_id uuid not null,id uuid not null default gen_random_uuid(),
 assessment text not null check(length(trim(assessment)) between 1 and 2000),
 priority text not null check(priority in ('urgent','routine')),owner_id uuid not null,
 status text not null default 'open' check(status in ('open','underway','resolved')),outcome text,
 created_at timestamptz not null default now(), primary key(organization_id,incident_id,id),
 foreign key(organization_id,incident_id) references public.incidents,
 foreign key(owner_id) references auth.users);
alter table public.recovery_tasks enable row level security;
revoke all on public.recovery_tasks from public,anon,authenticated;
grant select on public.recovery_tasks to authenticated;
create policy recovery_members on public.recovery_tasks for select to authenticated using
 (organization_id in(select organization_id from public.memberships where user_id=(select auth.uid())));

create function public.recovery_command(org uuid,incident uuid,expected bigint,request uuid,operation text,
 task uuid default null,assessment text default null,priority text default null,owner_id uuid default null,outcome text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid; payload jsonb:=jsonb_build_array('recovery.v1',incident,expected,operation,task,assessment,priority,owner_id,outcome);
 receipt jsonb; i public.incidents; t public.recovery_tasks; subject uuid:=incident;rev bigint; doc jsonb;
begin
 actor:=setu_private.authorize(org,case when operation in ('start','resolve') then array['coordinator','field'] else array['coordinator'] end);
 select * into strict i from public.incidents where (organization_id,id)=(org,incident) for update;
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if i.after_action is not null then raise exception 'incident_closed';end if;
 if i.revision<>expected or expected is null then raise exception 'stale_revision';end if;
 if operation='assess' then
  if not exists(select from public.memberships m where (m.organization_id,m.user_id)=(org,owner_id) and role in ('coordinator','field')) then raise exception 'invalid_owner';end if;
  insert into public.recovery_tasks(organization_id,incident_id,assessment,priority,owner_id) values(org,incident,trim(assessment),priority,owner_id) returning id into subject;
 elsif operation in ('start','resolve') then
  select * into t from public.recovery_tasks where (organization_id,incident_id,id)=(org,incident,task);
  if not found then raise exception 'missing_inputs';end if;
  if t.owner_id<>actor and not exists(select from public.memberships where organization_id=org and user_id=actor and role='coordinator') then raise exception 'authorization_failure';end if;
  if operation='start' and t.status<>'open' or operation='resolve' and (t.status<>'underway' or nullif(trim(outcome),'') is null or length(outcome)>2000) then raise exception 'invalid_transition';end if;
  update public.recovery_tasks set status=case when operation='start' then 'underway' else 'resolved' end,outcome=case when operation='resolve' then trim(recovery_command.outcome) end where (organization_id,incident_id,id)=(org,incident,task);
  subject:=task;
 elsif operation='close' then
  if nullif(trim(outcome),'') is null or length(outcome)>2000 then raise exception 'closure_note_required';end if;
  if exists(select from public.assignments where (organization_id,incident_id)=(org,incident) and state not in ('completed','cancelled'))
    or exists(select from public.recovery_tasks where (organization_id,incident_id)=(org,incident) and status<>'resolved')
    or exists(select from public.resource_reservations where (organization_id,incident_id)=(org,incident) and active)
    or exists(select from public.stock_reservations where (organization_id,incident_id)=(org,incident) and active)
    or exists(select from public.solve_jobs where (organization_id,incident_id)=(org,incident) and status in ('queued','leased'))
    or exists(select from public.evidence where (organization_id,incident_id)=(org,incident) and record->>'review'='pending')
  then raise exception 'outstanding_work';end if;
 else raise exception 'invalid_operation';end if;
 rev:=setu_private.bump(org,incident,actor,'recovery_'||operation,subject);
 if operation='close' then
  doc:=jsonb_build_object('schema','setu.after-action.v1','incident',incident,'organization',org,'mode',i.mode,'revision',rev,'closed_at',now(),'closed_by',actor,'summary',trim(outcome),
  'handover',public.get_handover(org,incident,rev),
  'decisions',coalesce((select jsonb_agg(to_jsonb(a) order by revision) from public.approved_policies a where (a.organization_id,a.incident_id)=(org,incident)),'[]'),
  'assessments',coalesce((select jsonb_agg(to_jsonb(r) order by created_at,id) from public.recovery_tasks r where (r.organization_id,r.incident_id)=(org,incident)),'[]'),
  'reports',coalesce((select jsonb_agg(to_jsonb(f) order by received_at,id) from public.field_reports f where (f.organization_id,f.incident_id)=(org,incident)),'[]'),
  'stock_reconciliation',coalesce((select jsonb_agg(to_jsonb(s) order by assignment_id,lot_id) from public.stock_reservations s where (s.organization_id,s.incident_id)=(org,incident)),'[]'),
  'history',coalesce((select jsonb_agg(to_jsonb(e) order by occurred_at,id) from public.audit_events e where (e.organization_id,e.incident_id)=(org,incident)),'[]'));
  update public.incidents set after_action=doc where (organization_id,id)=(org,incident);
 end if;
 return setu_private.save(org,actor,request,payload,jsonb_build_object('revision',rev,'subject',subject));
end $$;
create function setu_private.closed_incident_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if old.after_action is not null then raise exception 'incident_closed'; end if;
 return new;
end $$;
create trigger closed_incident_guard before update on public.incidents for each row execute function setu_private.closed_incident_guard();
create function setu_private.closed_job_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if (select after_action is not null from public.incidents where (organization_id,id)=(new.organization_id,new.incident_id) for update) then raise exception 'incident_closed';end if;
 return new;
end $$;
create trigger closed_job_guard before insert on public.solve_jobs for each row execute function setu_private.closed_job_guard();
revoke all on function public.field_personnel(uuid),public.recovery_command(uuid,uuid,bigint,uuid,text,uuid,text,text,uuid,text) from public,anon;
grant execute on function public.field_personnel(uuid),public.recovery_command(uuid,uuid,bigint,uuid,text,uuid,text,text,uuid,text) to authenticated;
commit;
