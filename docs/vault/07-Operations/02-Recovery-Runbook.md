# Restore and upgrade

Use an isolated local database for the drill. From the repository root with the scoped local stack running, execute `PYTHONPATH=services/engine/src uv run --project services/engine --frozen python supabase/tests/restore_drill.py --output /tmp/setu-restore.json`. The script exports a repeatable-read snapshot, writes a private custom-format PostgreSQL archive outside Git, creates a fresh database and verifies counts, artifact hashes, RLS, the exclusion constraint and deterministic replay against a compatible installed engine. Raw source payloads are stored in PostgreSQL. The drill refuses an incomplete backup when external storage objects exist.

The November drill restored and verified a database containing 35 saved runs in 0.661 seconds. At validation the snapshot was 0.945 seconds old; measured row-count changes across the monitored tables were zero. The recovery check replayed one compatible complete run. These local measurements do not establish a hosted recovery objective. The source cluster's Supabase and worker roles already existed. For a separate host, provision matching roles and extension versions, restore all external objects alongside database state, verify references, replay and recheck tenant isolation before switching clients.

Run `node supabase/tests/tenant-workflow.mjs --upgrade` to test two production app-shell builds at the same origin. The drill queues a report, revokes membership, replaces the shell, activates the new worker after closing the old page, restores membership and verifies a single server receipt. Unsent content remains partitioned by user and organization. Roll back the frontend and worker to the paired verified build when necessary; preserve drafts, receipts and the original database. Deploy schema changes with forward-compatible migrations and use the isolated restore before any destructive recovery.

[[01-Release-Runbook]] · [[SETU-020]]

## Pilot schema and rollback

Apply the four 20261207 migrations in filename order after 202612060001. Before migration, save a restricted custom-format database archive, record its checksum, and inventory storage objects. Back up referenced object bytes separately if any exist. Closed incident exports contain tenant data. Keep raw backups and credentials out of this vault.

For a frontend regression, redeploy the previous verified client and keep the new tables and sealed closure records. Previous clients can show controls on a closed incident; the database rejects writes. Previously queued submit_report commands still work. A browser with new offline submissions requires a client that understands submit_observation and report_assignment_progress to manage them. Restore a database backup only into an isolated target, check archived payload hashes, replay, closure documents, auth and resource constraints before considering cutover. Replacing staging data requires an explicit decision about writes since backup.

Run supabase/tests/restore_drill.py against the dedicated local stack. Use qualification_stack.py and independent_restore.py for a separate container, ports and volume. Run the scoped two-account pilot check after applying migrations. Start the free planner with its existing Render configuration. Keep scheduled collection disabled unless the operators explicitly budget the usage.
