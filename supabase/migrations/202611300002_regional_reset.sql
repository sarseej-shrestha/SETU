begin;
create function public.reset_robert_exercise(org uuid,request uuid,variant text,settings jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid; payload jsonb:=jsonb_build_array('reset_robert.v1',variant,settings); receipt jsonb; fresh jsonb; prepared jsonb;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);
 if receipt is not null then return receipt; end if;
 if variant is null or variant not in ('A','B') then raise exception 'invalid_variant';end if;
 fresh:=public.create_incident(org,gen_random_uuid(),'Robert handover '||variant,'America/Chicago','exercise');
 prepared:=public.prepare_robert_exercise(org,(fresh->>'id')::uuid,(fresh->>'revision')::bigint,gen_random_uuid(),settings,'temporary');
 return setu_private.save(org,actor,request,payload,fresh||prepared);
end $$;
revoke all on function public.reset_robert_exercise(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.reset_robert_exercise(uuid,uuid,text,jsonb) to authenticated;
commit;
