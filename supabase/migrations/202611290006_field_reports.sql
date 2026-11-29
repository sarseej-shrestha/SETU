begin;
create function public.submit_report(org uuid,incident uuid,request uuid,description text,observed_at timestamptz default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;payload jsonb:=jsonb_build_array('report',incident,description,observed_at); receipt jsonb; report uuid; rev bigint; at_time timestamptz:=clock_timestamp(); digest text;
begin
 actor:=setu_private.authorize(org,array['coordinator','field']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident for update) then raise exception 'missing_inputs';end if;
 insert into public.field_reports(organization_id,incident_id,author_id,received_at,observed_at,description) values(org,incident,actor,at_time,observed_at,description) returning id into report;
 digest:=encode(extensions.digest(payload::text,'sha256'),'hex');
 insert into public.evidence(organization_id,incident_id,id,source,source_revision,payload_hash,received_at,record)
 values(org,incident,report,'field',report::text,digest,at_time,jsonb_build_object('version','setu.v1','kind','evidence','organization_id',org,'incident_id',incident,'id',report,'revision',1,'source','field','source_revision',report,'payload_sha256',digest,'observed',jsonb_build_object('time',to_char(observed_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'precision',case when observed_at is null then 'unknown' else 'fractional' end),'issued',jsonb_build_object('time',null,'precision','unknown'),'received',to_char(at_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'validity',null,'footprint',null,'units',null,'datum',null,'flags',jsonb_build_array('field_report'),'provenance','field_reports/'||report,'review','pending'));
 rev:=setu_private.bump(org,incident,actor,'field_report_received',report);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('report_id',report,'revision',rev));
end $$;
create function public.review_evidence(org uuid,incident uuid,evidence uuid,expected bigint,decision text,reason text,request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;payload jsonb:=jsonb_build_array('review',incident,evidence,expected,decision,reason);receipt jsonb;rev bigint;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=expected for update) then raise exception 'stale_revision';end if;
 if nullif(trim(reason),'') is null then raise exception 'missing_inputs';end if;
 insert into public.evidence_reviews values(org,incident,evidence,expected+1,actor,decision,reason,now());
 update public.evidence set record=jsonb_set(jsonb_set(record,'{review}',to_jsonb(decision)),'{revision}',to_jsonb((record->>'revision')::bigint+1)) where organization_id=org and incident_id=incident and id=evidence;
 rev:=setu_private.bump(org,incident,actor,'evidence_reviewed',evidence);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('revision',rev,'decision',decision));
end $$;
revoke all on function public.submit_report(uuid,uuid,uuid,text,timestamptz), public.review_evidence(uuid,uuid,uuid,bigint,text,text,uuid) from public,anon;
grant execute on function public.submit_report(uuid,uuid,uuid,text,timestamptz), public.review_evidence(uuid,uuid,uuid,bigint,text,text,uuid) to authenticated;
commit;
