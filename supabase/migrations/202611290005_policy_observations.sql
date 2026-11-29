begin;
create table public.policy_observations (
 organization_id uuid not null, incident_id uuid not null,run_id uuid not null,policy_hash text not null,
 outcome text not null, observer uuid not null references auth.users,source_note text not null,received_at timestamptz not null default now(),
 primary key(organization_id,incident_id,run_id,policy_hash),
 foreign key(organization_id,incident_id,run_id) references public.solve_runs
);
alter table public.policy_observations enable row level security;
revoke all on public.policy_observations from public,anon,authenticated;
grant select on public.policy_observations to authenticated;
create policy observations_member on public.policy_observations for select to authenticated using(organization_id in(select organization_id from public.memberships where user_id=(select auth.uid())));
create function public.record_observation(org uuid,incident uuid,run uuid,policy text,outcome text,note text,request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid; payload jsonb:=jsonb_build_array('observation',incident,run,policy,outcome,note); receipt jsonb; rev bigint;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 perform 1 from public.incidents where organization_id=org and id=incident for update;
 if nullif(trim(note),'') is null or outcome='unconditional' then raise exception 'missing_inputs';end if;
 if not exists(select from public.assignments a cross join lateral jsonb_array_elements(a.commands->'branches') b
 where a.organization_id=org and a.incident_id=incident and a.run_id=run and a.policy_hash=policy and b->>0=record_observation.outcome) then raise exception 'unknown_observation';end if;
 insert into public.policy_observations(organization_id,incident_id,run_id,policy_hash,outcome,observer,source_note) values(org,incident,run,policy,outcome,actor,note);
 rev:=setu_private.bump(org,incident,actor,'inspection_observed',run);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('revision',rev,'outcome',outcome));
exception when unique_violation then raise exception 'observation_conflict';
end $$;
revoke all on function public.record_observation(uuid,uuid,uuid,text,text,text,uuid) from public,anon;
grant execute on function public.record_observation(uuid,uuid,uuid,text,text,text,uuid) to authenticated;

create function setu_private.guard_branch() returns trigger language plpgsql set search_path='' as $$
declare obs text; initial boolean; has_followup boolean; applicable boolean;
begin
 if new.state not in ('underway','completed') then return new; end if;
 if not exists(select from jsonb_array_elements(new.commands->'branches') b where b->>0<>'unconditional') then return new;end if;
 select exists(select from jsonb_array_elements(new.commands->'initial') c where c->>'crew'=new.commands->>'crew') into initial;
 select exists(select from jsonb_array_elements(new.commands->'branches') b cross join lateral jsonb_array_elements(b->1)c where c->>'crew'=new.commands->>'crew') into has_followup;
 if initial and (new.state='underway' or not has_followup) then return new;end if;
 select outcome into obs from public.policy_observations where organization_id=new.organization_id and incident_id=new.incident_id and run_id=new.run_id and policy_hash=new.policy_hash;
 if not found then raise exception 'observation_required';end if;
 select exists(select from jsonb_array_elements(new.commands->'branches') b cross join lateral jsonb_array_elements(b->1)c where b->>0=obs and c->>'crew'=new.commands->>'crew') into applicable;
 if not initial and not applicable then raise exception 'branch_inactive';end if;
 return new;
end $$;
create trigger assignment_branch before update of state on public.assignments for each row execute function setu_private.guard_branch();
commit;
