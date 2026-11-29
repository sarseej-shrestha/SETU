begin;
create function public.set_assignment_owner(org uuid,incident uuid,assignment uuid,expected bigint,field_user uuid,request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;payload jsonb:=jsonb_build_array('assign_owner',incident,assignment,expected,field_user);receipt jsonb;rev bigint;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 perform 1 from public.incidents where organization_id=org and id=incident for update;
 if not exists(select from public.memberships where organization_id=org and user_id=field_user and role in ('field','coordinator') for share) then raise exception 'authorization_failure';end if;
 update public.assignments set assignee=field_user,revision=revision+1 where organization_id=org and incident_id=incident and id=assignment and state='reserved' and revision=expected;
 if not found then raise exception 'stale_revision';end if;
 rev:=setu_private.bump(org,incident,actor,'assignment_delegated',assignment);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('revision',rev));
end $$;
revoke all on function public.set_assignment_owner(uuid,uuid,uuid,bigint,uuid,uuid) from public,anon;
grant execute on function public.set_assignment_owner(uuid,uuid,uuid,bigint,uuid,uuid) to authenticated;
commit;
