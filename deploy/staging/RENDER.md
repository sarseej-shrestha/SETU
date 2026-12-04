# SETU exercise staging on Render and Supabase

Use one Render Hobby workspace with one infrastructure operator, a Static Site and one paid Starter Background Worker in Virginia. Use a dedicated Supabase Pro organization with a single Micro project in Northern Virginia (us-east-1). The coordinator and field user are application accounts. The static site's assigned HTTPS onrender.com address supports browser service workers and Auth redirects. Render supplies DNS and TLS. The worker has no public listener. Jobs, stock, snapshots and source artifacts live in PostgreSQL. Keep external attachments and scheduled feeds off for the frozen exercise.

## Monthly budget in USD

Verified December 4, 2026. Render Hobby and the static site have a $0 subscription. One always-running 0.5 CPU / 512 MB Starter worker costs about $7 per month, prorated by running time. Supabase Pro costs $25 per organization per month up front. Its $10 monthly compute credit covers the first Micro at $0.01344/hour. Budget **about $32 for a full month** within quotas, before taxes. The paid database tier avoids inactivity pauses and includes daily database backups. Extra projects, bandwidth, builds and excess storage can raise the bill. This layout uses the included shared pooler, provider hostname and ephemeral worker filesystem. Render Hobby permits one infrastructure member. [Render plans](https://render.com/pricing) · [Compute sizes](https://render.com/docs/compute-plans) · [Workspace seats](https://render.com/docs/platform-features-by-plan) · [Supabase plans](https://supabase.com/pricing) · [Compute credit](https://supabase.com/docs/guides/platform/manage-your-usage/compute)

## Database connection and resource evidence

Choose **Connect → Session pooler**, port **5432**. Copy the exact regional host from the project. With IPv4 the backend keeps the same database session until disconnect. SETU uses Psycopg prepared statements, a persistent solver connection, a short committed claim with row locks and SKIP LOCKED, then a token-checked publication. Source collection uses another connection and holds a session advisory lock across the due check and provider call. Transaction pooling on port 6543 cannot guarantee those session semantics. Browser traffic goes to the project's HTTPS Data and Auth APIs. [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Supavisor session semantics](https://supabase.com/kb/troubleshooting/supavisor-faq-YyP5tI)

The local deployment test used the production linux/amd64 worker under emulation, 0.5 CPU, 512,000,000 bytes memory and no additional swap. With feeds off, one Robert solve on the 20-edge exercise graph claimed its real lease, produced ranked candidates and published through Supavisor 2.10.2. Peak cgroup memory in the first passing run was 55,660,544 bytes. A second run peaked at 58,228,736 bytes while verifying hostname-checked TLS with an ephemeral local certificate and the exact worker CA mount. Two independent IPv4 clients verified session_user, preparation and cross-transaction lock exclusion, release and reacquisition. This sizes a single bounded exercise worker. Before inviting participants, measure queue delays and memory on native hosted compute. Repeat under simultaneous ingestion before enabling feeds. [Render workers](https://render.com/docs/background-workers) · [Image architecture](https://render.com/docs/deploying-an-image)

## Provision in order

1. Create the deployment operator's Render account and keep the default Hobby workspace. Create a Supabase account and enable MFA on both. These account steps can be taken before authorizing spending. [Render dashboard](https://dashboard.render.com/) · [Supabase dashboard](https://supabase.com/dashboard)
2. When ready to incur the monthly charge, create a dedicated Supabase Pro organization and one Micro project in the specific Northern Virginia region. Save the generated database password in the operator's password manager. Record the project reference, region, public project URL, publishable key and exact **Session pooler** host from Connect. In Database Settings download the server root CA and enable SSL enforcement on this fresh project. Confirm PostgreSQL 17, the release-qualified major version. Keep Auth and the Data API enabled, public and graphql_public exposed, and extensions on the extra search path. Disable public signups. Create and confirm two password-based Auth users in Authentication → Users. Record their UUIDs and generate a third UUID for the exercise organization. [Supabase regions](https://supabase.com/docs/guides/platform/regions) · [Verifying TLS](https://supabase.com/docs/guides/database/psql) · [Both pooler TLS connections](https://supabase.com/docs/guides/platform/ssl-enforcement)
3. On a trusted operator machine use the pinned tool versions in the [release runbook](README.md). Set the non-secret SETU_PROJECT_REF, SETU_POOLER_HOST, SETU_DB_CA_FILE (local absolute PEM path), SETU_EXERCISE_ORG, SETU_COMMANDER_ID and SETU_FIELD_ID. Use a password-manager session or a restricted local secret file outside the checkout to inject SETU_ADMIN_DSN. The explicit database URL supplies authentication to the migration CLI. The admin URI uses user postgres.PROJECT_REF, the Session pooler host, port 5432, database postgres, sslmode=verify-full and sslrootcert pointing to the operator's PEM. Percent-encode URI credentials and paths. Use a private shell with command tracing off. From the release root run the following after authorization:

   ```sh
   export PYTHONPATH=services/engine/src
   uv sync --project services/engine --frozen
   uv run --project services/engine --frozen python deploy/staging/preflight.py --phase provision
   supabase db push --db-url "$SETU_ADMIN_DSN" --dry-run
   supabase db push --db-url "$SETU_ADMIN_DSN"
   psql "$SETU_ADMIN_DSN" -v org="$SETU_EXERCISE_ORG" -v commander="$SETU_COMMANDER_ID" -v field_user="$SETU_FIELD_ID" -f deploy/staging/provision.sql
   uv run --project services/engine --frozen python regions/robert-v1/package.py --install
   ```

   Review the dry-run target and 21 migrations before applying. In interactive psql use the password commands `\password setu_stage_solver` and `\password setu_stage_ingestor` to set separate random passwords. Record them in the password manager. Raw source payloads and solve artifacts are held in the database. Keep the exercise isolated from production tenants.
4. Authorize publication of the verified release branch to an owner-controlled private GitHub repository, then grant the Render GitHub App access only to that repository. The current checkout has no remote. Account creation and preparation of these files do not publish code. In Render select **New → Blueprint**, choose the repository and release/december-2026, then enter **deploy/staging/render.yaml** as the Blueprint path. Review one free static site and one paid worker before applying. Manual code promotion is configured for both. Disable Blueprint Auto Sync in its settings after creation to keep later infrastructure changes subject to manual promotion. Initial Blueprint creation starts deployment. [Render Blueprint setup](https://render.com/docs/infrastructure-as-code) · [Static sites and HTTPS](https://render.com/docs/static-sites)
5. Enter VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the static site's two Blueprint prompts. They are public browser settings. Enter SETU_WORKER_DSN only in the worker's secret prompt. Use the following URI shape with privately filled values:

   ```text
   postgresql://setu_stage_solver.PROJECT_REF:ENCODED_PASSWORD@SESSION_POOLER_HOST:5432/postgres?sslmode=verify-full&sslrootcert=/etc/secrets/db-ca.pem
   ```

   In the worker's Environment → Secret Files add **db-ca.pem** containing the downloaded PEM, then save and redeploy the worker. It retries until the file is available. The Docker entrypoint starts /srv/setu/.venv/bin/python -m setu.worker with UID 65532 and group 1000 for Render's secret mount. On the operator machine validate the worker settings with `uv run --project services/engine --frozen python deploy/staging/preflight.py --phase render-worker` using the same DSN and the local CA path in SETU_DB_CA_FILE. For a later authorized source drill, add SETU_FEEDS and SETU_INGEST_DSN only on the worker, with the same pool endpoint and TLS settings and the separate setu_stage_ingestor.PROJECT_REF login. The [environment table](README.md#configuration-ownership) describes feed scoping. [Secret files](https://render.com/docs/docker-secrets)
6. Copy the assigned web hostname into SETU_WEB_HOST. In Supabase Authentication → URL Configuration set Site URL to the exact HTTPS origin and allow the exact /operations URL. On the operator workstation inject the two users' SETU_EXERCISE_EMAIL, SETU_EXERCISE_PASSWORD, SETU_FIELD_EMAIL and SETU_FIELD_PASSWORD from the password manager only for qualification. Keep admin and smoke credentials out of both hosted services.

## Acceptance and rollback

Run these on the operator workstation after staging verification is authorized. The smoke creates an isolated exercise. Qualify the Render build's revision, TLS, shell routing and actual worker results before approving participant use.

```sh
curl -fsSI "https://$SETU_WEB_HOST/operations"
curl -fsSI "https://$SETU_WEB_HOST/sw.js"
uv run --project services/engine --frozen python deploy/staging/preflight.py --phase verification
npm ci
npx playwright install chromium
node deploy/staging/smoke.mjs --hosted
psql "$SETU_MONITOR_DSN" -v org="$SETU_EXERCISE_ORG" -f supabase/tests/monitor_exercise.sql
SETU_EXERCISE_URL="$VITE_SUPABASE_URL" SETU_EXERCISE_PUBLIC_KEY="$VITE_SUPABASE_PUBLISHABLE_KEY" SETU_AUTHORIZED_HOST="$SETU_PROJECT_REF.supabase.co" uv run --project services/engine --frozen python scripts/regional-latency.py --environment hosted --requests 50 --concurrency 2 --output /tmp/setu-hosted-latency.json
```

Use the operator's scoped read connection for SETU_MONITOR_DSN. Verify queue age, expired leases and retries alongside Render's process and memory metrics. Run the image's heartbeat check with `/srv/setu/.venv/bin/python -m setu.worker.health` in the worker shell. Test concurrent approvals, offline reload, reauthentication and worker restart before declaring hosted qualification. Back up the database and referenced objects before migrations. For a compatible rollback, manually deploy the preceding matched web and worker Git commit through Render and reinstall its matching regional template. Confirm the assigned origin stays the same, then rerun health and the two-user smoke. For incompatible database changes restore the database and artifacts into an isolated project and reconcile assignments and outbox receipts before switching the web origin's project configuration. [Recovery procedure](README.md#recovery-and-rollback)

Safe handoff identifiers are the private repository owner/name and release SHA, Render workspace and service IDs, assigned web URL, Supabase project ref and region, exact pooler hostname, and the exercise organization and two Auth user UUIDs. Keep passwords, DSNs, access tokens and server keys in their assigned secret stores.

For repeatable local checks build the worker using scripts/build-worker.sh with a local stage tag and linux/amd64. Set SETU_TEST_WORKER_IMAGE to that tag. From the release root with the frozen Python environment, PYTHONPATH=services/engine/src and the local Robert Supabase stack, run deploy/staging/test_session.py and deploy/staging/test_package.py with Python. The session test creates and removes an isolated test tenant, database role and three local containers. Validate the Blueprint against the [published Render JSON Schema](https://render.com/schema/render.yaml.json). Hosted managed TLS and latency require a provisioned project.
