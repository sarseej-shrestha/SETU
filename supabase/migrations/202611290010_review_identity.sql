create or replace function public.review_evidence(org uuid,incident uuid,evidence uuid,expected bigint,decision text,reason text,request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;payload jsonb:=jsonb_build_array('review',incident,evidence,expected,decision,reason);receipt jsonb;rev bigint;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=expected for update) then raise exception 'stale_revision';end if;
 if nullif(trim(reason),'') is null then raise exception 'missing_inputs';end if;
 insert into public.evidence_reviews values(org,incident,evidence,expected+1,actor,decision,reason,now());
 update public.evidence set record=jsonb_set(jsonb_set(record,'{review}',to_jsonb(decision)),'{revision}',to_jsonb((record->>'revision')::bigint+1)) where organization_id=org and incident_id=incident and id=review_evidence.evidence;
 rev:=setu_private.bump(org,incident,actor,'evidence_reviewed',evidence);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('revision',rev,'decision',decision));
end $$;
