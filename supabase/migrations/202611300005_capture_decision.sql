begin;
create function setu_private.capture_decision() returns trigger language plpgsql set search_path='' as $$
declare binding jsonb;
begin
 select a.decision into binding from public.approved_policies a
 where (a.organization_id,a.incident_id)=(new.organization_id,new.incident_id) and a.revision<=new.revision order by a.revision desc limit 1;
 new.document:=new.document||jsonb_build_object('decision',binding);
 return new;
end $$;
create trigger capture_handover_decision before insert on public.handovers for each row execute function setu_private.capture_decision();
commit;
