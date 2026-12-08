begin;
alter table public.observation_context add column assignment_id uuid, add column progress_kind text check(progress_kind in ('progress','blocked')),
 add foreign key(organization_id,incident_id,assignment_id) references public.assignments;
create function public.report_assignment_progress(org uuid,incident uuid,request uuid,assignment uuid,kind text,note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=setu_private.authorize(org,array['field','coordinator']);p jsonb:=jsonb_build_array('progress.v1',incident,assignment,kind,note);r jsonb;
begin
 r:=setu_private.previous(org,actor,request,p);if r is not null then return r;end if;
 perform 1 from public.incidents where (organization_id,id)=(org,incident) for update;
 if not exists(select from public.assignments a where (a.organization_id,a.incident_id,a.id)=(org,incident,assignment) and a.state in ('acknowledged','underway') and (a.assignee=actor or exists(select from public.memberships where organization_id=org and user_id=actor and role='coordinator'))) then raise exception 'authorization_failure';end if;
 if kind is null or kind not in ('progress','blocked') or length(trim(coalesce(note,''))) not between 1 and 2000 then raise exception 'invalid_progress';end if;
 r:=public.submit_report(org,incident,gen_random_uuid(),kind||': '||trim(note),null);
 insert into public.observation_context(organization_id,incident_id,report_id,assignment_id,progress_kind) values(org,incident,(r->>'report_id')::uuid,assignment,kind);
 return setu_private.save(org,actor,request,p,r);
end $$;
revoke all on function public.report_assignment_progress(uuid,uuid,uuid,uuid,text,text) from public,anon;
grant execute on function public.report_assignment_progress(uuid,uuid,uuid,uuid,text,text) to authenticated;
create function setu_private.capture_observation_context() returns trigger language plpgsql set search_path='' as $$
begin
 new.after_action:=new.after_action||jsonb_build_object('observation_context',coalesce((select jsonb_agg(to_jsonb(x) order by report_id) from public.observation_context x where (organization_id,incident_id)=(new.organization_id,new.id)),'[]'),
 'reviews',coalesce((select jsonb_agg(to_jsonb(e) order by reviewed_at,revision) from public.evidence_reviews e where (organization_id,incident_id)=(new.organization_id,new.id)),'[]'));
 return new;
end $$;
create trigger capture_observation_context before update of after_action on public.incidents for each row when(old.after_action is null and new.after_action is not null) execute function setu_private.capture_observation_context();
commit;
