-- Use a monitoring session permitted to read these rows. Supply org with psql -v org=UUID.
select status,count(*) as jobs,
       max(clock_timestamp()-due_at) filter (where status='queued' and due_at<=clock_timestamp()) as oldest_due,
       count(*) filter(where status='leased' and lease_expires<=clock_timestamp()) as expired_leases
from public.solve_jobs where organization_id=:'org'::uuid group by status order by status;
select feed,last_success,last_attempt,(clock_timestamp()-last_success) as source_age,failure
from public.source_health where organization_id=:'org'::uuid order by feed;
