# SETU staging deployment

Use the [Render and Supabase provisioning guide](RENDER.md) and [service Blueprint](render.yaml) for new staging. The Compose instructions below reproduce the earlier local qualification. Their VM, DNS and direct IPv6 assumptions apply only to that configuration.

## Historical Compose qualification

This specification targets **one existing Linux AMD64 VM and one dedicated managed Supabase staging project**. No destination has been authorized or deployed. The repository's existing Vite web build and persistent PostgreSQL worker are preserved.

## Destination and artifacts

Use an IPv6-capable VM with Docker Engine, Buildx and Compose, 2 vCPUs, 4 GiB RAM and 20 GiB persistent storage. These are proposed staging allocations. Run one worker with a 1 GiB / 1 CPU limit and one Caddy static server with 256 MiB. Permit inbound 80/443 for the staging DNS name and outbound HTTPS, DNS and direct TLS PostgreSQL on 5432. Restrict administrative access to the deployment operator. Point the authorized A/AAAA records at this VM. Keep Caddy's TLS volumes across releases. Caddy manages the certificate after DNS and ports work. [Automatic HTTPS](https://caddyserver.com/docs/automatic-https)

The worker image starts `/srv/setu/.venv/bin/python -m setu.worker` as UID 65532. Caddy serves dist, maps /operations to index.html, revalidates the shell and service worker, and caches fingerprinted assets. The browser connects directly to the project HTTPS API. Authenticated responses and map tiles stay outside the static origin's asset cache.

Tested worker tag: `setu-worker:stage-74b6651`. Tested linux/amd64 platform ID: `sha256:052f8bb30e479a167a0450fdfcabb3a0f7528f7c9ff091641e742a8bd85ee247`. The retained BuildKit manifest-list digest from that build is `sha256:afd9f5377de665a566b0e540d22d00b0775a5a2f8bb88c7c08582af2cd5815f3`. Rasterio read and wrote an in-memory TIFF and the image solved actual leased jobs under AMD64 emulation locally. Native host timing and TLS issuance remain staging gates.

## Configuration ownership

Supply values through the approved host or CI secret manager. Load only the entries needed by each process. The preflight and qualification account run on the deployment operator's machine. Never commit an environment file. Use `docker compose config --quiet` to validate without rendering secrets.

| Name | Scope and exact requirement |
|---|---|
| SETU_WEB_HOST | Public staging DNS hostname without scheme or path. Only Caddy needs it at runtime. |
| SETU_PROJECT_REF | Dedicated 20-character managed project reference. For Auth set Site URL to https://$SETU_WEB_HOST and allow the exact https://$SETU_WEB_HOST/operations redirect. Disable public signup and provision password test accounts privately. |
| VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY | Build-time public values. Use https://$SETU_PROJECT_REF.supabase.co and that project's publishable key. |
| SETU_WORKER_IMAGE, SETU_WORKER_DIGEST | Local tag and verified linux/amd64 platform ID above. Recheck after artifact transfer. Compose uses pull_policy never. |
| SETU_DB_CA_FILE | Absolute host path to the managed project's trusted PEM CA. Compose mounts it read-only at /run/setu/ca.crt, readable by UID 65532. |
| SETU_WORKER_DSN | Worker secret. Use db.$SETU_PROJECT_REF.supabase.co:5432/postgres, role setu_stage_solver, project-specific password, sslmode=verify-full and sslrootcert=/run/setu/ca.crt. Use the direct IPv6 endpoint for this persistent service. [Supabase connection guidance](https://supabase.com/docs/guides/database/connecting-to-postgres) |
| SETU_INGEST_DSN, SETU_FEEDS | Optional pair on the worker. Use the same TLS settings with role setu_stage_ingestor. Set a JSON array of feed definitions scoped to SETU_EXERCISE_ORG, e.g. provider gdacs with interval_s 900 or provider nwps with station ROBL1 and interval_s 900. Omit both for a frozen exercise. |
| SETU_ADMIN_DSN | Provisioning operator only. Managed migration/admin account with schema migration, role creation and membership-grant authority. Connect directly to db.$SETU_PROJECT_REF.supabase.co using sslmode=verify-full. For host-side clients use the host CA path in its TLS options. |
| SUPABASE_ACCESS_TOKEN, SUPABASE_DB_PASSWORD | Supabase CLI identity and database credentials for the selected staging project. Keep out of Compose, Vite and test packets. |
| SETU_EXERCISE_ORG, SETU_COMMANDER_ID, SETU_FIELD_ID | One new exercise tenant UUID and UUIDs of two dedicated pre-created Auth users. Coordinator selects/approves/assigns; field account acknowledges and records outcomes. Use no operational tenants or reports. |
| SETU_EXERCISE_EMAIL, SETU_EXERCISE_PASSWORD, SETU_FIELD_EMAIL, SETU_FIELD_PASSWORD | Dedicated browser smoke credentials. Inject into the qualification process only. |
| SETU_MONITOR_DSN | Authorized read account for tenant-filtered queue/source monitoring. For an isolated staging drill the operator may use the administrator connection. |
| SETU_EXERCISE_URL, SETU_EXERCISE_PUBLIC_KEY, SETU_AUTHORIZED_HOST | Timing harness inputs derived from the public project URL, publishable key and exact API hostname. |

## Prepare and promote on the authorized staging project

1. Use Node 24.22.3, Python 3.13.9, uv 0.13.10 and Supabase CLI 3.4.0. From the release checkout run `npm ci` and `uv sync --project services/engine --frozen`. Export PYTHONPATH=services/engine/src. Run `uv run --project services/engine --frozen python deploy/staging/preflight.py --phase provision` on the provisioning workstation. Run the default runtime phase on the VM and `--phase verification` on the smoke-test workstation. Each phase checks only its required settings. It exits nonzero for missing/invalid entries and reports names only. It needs no network and grants no authorization.
2. Build the production web assets with only the two approved VITE variables in scope using `npm run build`. Use `scripts/build-worker.sh setu-worker:stage-74b6651 linux/amd64` to build a worker from committed sources. For a previously qualified release, transport the exact image with docker save/load and the matching dist and release checkout using the approved artifact transfer. Rebuilding may generate new build provenance: qualify the new digest before selecting it.
3. Back up database state and all referenced evidence before migrating. SETU stores source bytes, snapshots, assignments and exercise results in Postgres. Disable external attachment storage for this staging design. If storage.objects is nonempty, include the privately copied tenant objects and hashes before promoting. Keep backups and the pre-update web/worker artifacts outside Git. Verify against a separate restore target.
4. Use managed PostgreSQL 17 with PostGIS and pgcrypto. Keep Auth and PostgREST available, expose public and graphql_public, include extensions on the API extra search path and keep setu_private inaccessible. Run `supabase link --project-ref "$SETU_PROJECT_REF"`, `supabase db push --dry-run`, review the project and migration plan, then `supabase db push`. The release contains 21 migrations ending at 202612010001_validate_run_binding.sql. They add objective-bound snapshots, approval metadata, historical v1 provenance and publication checks.
5. Provision the two Auth users in this project and run `psql "$SETU_ADMIN_DSN" -v org="$SETU_EXERCISE_ORG" -v commander="$SETU_COMMANDER_ID" -v field_user="$SETU_FIELD_ID" -f deploy/staging/provision.sql`. It rejects reused non-exercise tenants, out-of-scope users and excessive login memberships. Set unique login passwords via the approved secret workflow (psql's interactive password command supports this) and issue both scoped DSNs. Install the checked exercise template with `uv run --project services/engine --frozen python regions/robert-v1/package.py --install` under SETU_ADMIN_DSN. Keep the template and worker at matching engine revisions.
6. In the release directory on the VM, verify `docker image inspect --platform linux/amd64 --format '{{.Id}}' "$SETU_WORKER_IMAGE"`. Run `uv run --project services/engine --frozen python deploy/staging/preflight.py --artifacts` against the release dist and local image, and `docker compose -f deploy/staging/compose.yaml config --quiet`. Only after destination authorization run `docker compose -f deploy/staging/compose.yaml up -d`. No registry purchase or image push is required.
7. Check `docker compose -f deploy/staging/compose.yaml ps`, `docker compose -f deploy/staging/compose.yaml exec -T worker /srv/setu/.venv/bin/python -m setu.worker.health`, and `curl -fsSI "https://$SETU_WEB_HOST/operations"`. Check TLS and Cache-Control on sw.js. The worker refreshes its heartbeat on successful database polling. Monitor due age, expired leases, dead jobs and source freshness with `psql "$SETU_MONITOR_DSN" -v org="$SETU_EXERCISE_ORG" -f supabase/tests/monitor_exercise.sql`.
8. From the qualification machine run `npx playwright install chromium`, then `node deploy/staging/smoke.mjs --hosted`. It creates one new exercise, requests leximax on the deployed origin, delegates an approved assignment, signs in as field and verifies acknowledgment and the captured decision. Then run the timing command below. Record platform, tenant isolation, origin, queue state, pass/fail, web and worker digests. The full local regression harness is `scripts/verify-release.sh --local-stack` with SETU_WORKER_IMAGE set to the qualified image. For hosted qualification also exercise competing approvals, offline shell upgrade, expired login and lease takeover in this isolated tenant. Those hosted gates remain open.

```sh
SETU_EXERCISE_URL="$VITE_SUPABASE_URL" \
SETU_EXERCISE_PUBLIC_KEY="$VITE_SUPABASE_PUBLISHABLE_KEY" \
SETU_AUTHORIZED_HOST="$SETU_PROJECT_REF.supabase.co" \
uv run --project services/engine --frozen python scripts/regional-latency.py \
  --environment hosted --requests 50 --concurrency 2 --output /tmp/staging-latency.json
```

## Recovery and rollback

Stop new exercise commands at the web origin and restrict test API access before cutover. Record active assignments, pending jobs and lease expirations. Retain the data volumes, browser outbox, immutable solve runs and audit events. For a compatible application rollback, load the last qualified decision-contract-compatible worker image and web bundle, select its recorded tag/digest, reinstall its matching exercise template and run `docker compose -f deploy/staging/compose.yaml up -d`. Revalidate health and the two-account smoke. Superseded or incompatible work must be resubmitted against fresh incident state. Do not approve an archived recommendation as a replacement.

For rollback across the introduction of the decision contract, preserve the newer database for reconciliation, restore the verified pre-change backup into an independent project, include referenced objects, provision its scoped roles, restore its paired web/worker/template, and replay saved inputs using their recorded engine. Check tenant authorization and every commitment created after the backup cutoff before switching the test origin. The pre-objective worker cannot publish newly bound jobs. Never rewind the active database or discard unsent field reports during a drill.
