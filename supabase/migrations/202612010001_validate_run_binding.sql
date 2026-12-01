begin;
-- A result can become visible only under the snapshot the lease actually claimed.
create function setu_private.validate_run_binding() returns trigger language plpgsql set search_path='' as $$
declare binding jsonb;
begin
 if new.snapshot->>'decision_contract' is distinct from 'decision.v1' then return new;end if;
 binding:=jsonb_build_object('objective_version',new.snapshot->>'objective_version','engine_revision',new.snapshot->>'engine_revision',
 'input_revision',new.snapshot->'input_revision','data_mode',new.snapshot->>'data_mode','input_hash',new.input_hash);
 if new.result->'decision' is distinct from binding or jsonb_typeof(new.result->'alternatives') is distinct from 'array'
 or exists(select from jsonb_array_elements(new.result->'alternatives') p where p->'decision' is distinct from binding or coalesce(p->>'policy_hash','') !~ '^[0-9a-f]{64}$')
 then raise exception 'invalid_result_binding';end if;
 return new;
end $$;
create trigger validate_run_binding before insert on public.solve_runs for each row execute function setu_private.validate_run_binding();
commit;
