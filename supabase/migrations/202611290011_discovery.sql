begin;
create function public.open_discovery(org uuid,feed_name text,item text,source_version text,request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;payload jsonb:=jsonb_build_array('open_discovery',feed_name,item,source_version);receipt jsonb;src public.source_items;incident uuid;evidence uuid:=gen_random_uuid();rev bigint;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 select * into strict src from public.source_items where organization_id=org and feed=feed_name and item_key=item and revision=source_version;
 receipt:=public.create_incident(org,gen_random_uuid(),left(src.detail->>'title',200),'UTC',src.mode);
 incident:=(receipt->>'id')::uuid;
 insert into public.evidence(organization_id,incident_id,id,source,source_revision,payload_hash,received_at,record)
 values(org,incident,evidence,feed_name,item||'/'||source_version,src.hash,src.received_at,jsonb_build_object('version','setu.v1','kind','evidence','organization_id',org,'incident_id',incident,'id',evidence,'revision',1,'source',feed_name,'source_revision',source_version,'payload_sha256',src.hash,'observed',jsonb_build_object('time',null,'precision','unknown'),'issued',jsonb_build_object('time',null,'precision','unknown'),'received',to_char(src.received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'validity',null,'footprint',null,'units',null,'datum',null,'flags',jsonb_build_array('provider_discovery'),'provenance',item,'review','pending'));
 rev:=setu_private.bump(org,incident,actor,'source_attached',evidence);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('id',incident,'revision',rev));
end $$;
revoke all on function public.open_discovery(uuid,text,text,text,uuid) from public,anon;
grant execute on function public.open_discovery(uuid,text,text,text,uuid) to authenticated;
commit;
