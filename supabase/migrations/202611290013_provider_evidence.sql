begin;
alter table public.asset_restrictions add column region_version_id uuid;
alter table public.asset_restrictions add foreign key(organization_id,region_version_id) references public.region_versions;
create function public.attach_source(org uuid,incident uuid,expected bigint,feed_name text,item text,source_version text,request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;payload jsonb:=jsonb_build_array('attach_source',incident,expected,feed_name,item,source_version);receipt jsonb;src public.source_items; ev uuid:=gen_random_uuid(); rev bigint; issued text;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=expected for update) then raise exception 'stale_revision';end if;
 select * into strict src from public.source_items where organization_id=org and feed=feed_name and item_key=item and revision=source_version;
 issued:=src.detail->>'issued_time';
 insert into public.evidence(organization_id,incident_id,id,source,source_revision,payload_hash,received_at,record)
 values(org,incident,ev,feed_name,item||'/'||source_version,src.hash,src.received_at,jsonb_build_object('version','setu.v1','kind','evidence','organization_id',org,'incident_id',incident,'id',ev,'revision',1,'source',feed_name,'source_revision',item||'/'||source_version,'payload_sha256',src.hash,'observed',jsonb_build_object('time',null,'precision','unknown'),'issued',jsonb_build_object('time',issued,'precision',case when issued is null then 'unknown' when issued like '%.%' then 'fractional' else 'second' end),'received',to_char(src.received_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'validity',null,'footprint',null,'units',src.detail->>'units','datum',null,'flags',jsonb_build_array(src.mode,'review_candidate'),'provenance',item,'review','pending'));
 rev:=setu_private.bump(org,incident,actor,'source_attached',ev);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('revision',rev,'evidence_id',ev));
end $$;
create function public.confirm_restriction(org uuid,incident uuid,expected bigint,evidence_id uuid,region uuid,edge text,starts timestamptz,ends timestamptz,reason text,request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid;payload jsonb:=jsonb_build_array('confirm_restriction',incident,expected,evidence_id,region,edge,starts,ends,reason);receipt jsonb;rid uuid:=gen_random_uuid();rev bigint;
begin
 actor:=setu_private.authorize(org,array['coordinator']);
 receipt:=setu_private.previous(org,actor,request,payload);if receipt is not null then return receipt;end if;
 if not exists(select from public.incidents where organization_id=org and id=incident and revision=expected for update) then raise exception 'stale_revision';end if;
 if starts is null or ends is null or ends<=starts or nullif(trim(reason),'') is null then raise exception 'missing_inputs';end if;
 if not exists(select from public.evidence e where e.organization_id=org and e.incident_id=incident and e.id=confirm_restriction.evidence_id and e.source='field' and e.record->>'review'='accepted') then raise exception 'confirmed_field_evidence_required';end if;
 if not exists(select from public.region_versions r cross join lateral jsonb_array_elements(r.manifest->'edges') mapped where r.organization_id=org and r.id=region and mapped->>'id'=edge) then raise exception 'unknown_regional_edge';end if;
 insert into public.asset_restrictions(organization_id,incident_id,id,edge_id,evidence_id,effective,reason,region_version_id)
 values(org,incident,rid,extensions.uuid_generate_v5(region,edge),evidence_id,tstzrange(starts,ends,'[)'),reason,region);
 rev:=setu_private.bump(org,incident,actor,'restriction_confirmed',rid);
 return setu_private.save(org,actor,request,payload,jsonb_build_object('revision',rev,'restriction_id',rid));
end $$;
revoke all on function public.attach_source(uuid,uuid,bigint,text,text,text,uuid), public.confirm_restriction(uuid,uuid,bigint,uuid,uuid,text,timestamptz,timestamptz,text,uuid) from public,anon;
grant execute on function public.attach_source(uuid,uuid,bigint,text,text,text,uuid), public.confirm_restriction(uuid,uuid,bigint,uuid,uuid,text,timestamptz,timestamptz,text,uuid) to authenticated;
commit;
