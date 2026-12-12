# Robert water-service exercise

Open [SETU operations](https://setu-development.onrender.com/operations). The static frontend and on-demand Python planner run on Render. Supabase hosts authentication, incident state, solve snapshots, assignments and reservations. All three use free services. The planner handles one coordinator-initiated Robert exercise job per request. It opens a verified-TLS database connection, claims the job and publishes under its lease. It does no scheduled work while idle.

For the December 15 presentation, use the [two-presenter scripts, checkpoint setup, Q&A and rehearsal sheet](PRESENTATION.md). The earlier handover walkthrough below has its own timing receipt.

## Before presenting

1. Open the commander and field accounts in separate browser profiles. Use the saved exercise logins. Select the SETU exercise organization.
2. In the commander profile, open **Start a fresh regional exercise**, select **Matched exercise variant A**, then **Create fresh Robert exercise**. Check **Active incident**. Each reset creates a new incident in this organization and preserves earlier assignments, stock history and handovers.
3. Within five minutes of the presentation, click **Warm up planner with one crew** once. Wait for **Planner ready. Ranked policies saved.** and **Stored run objective · water.v1**. This exercises login, queueing, the worker and result storage. Leave this run unapproved. The first request after idle can take longer. If interrupted, use **Refresh operational state** and, for a pending job, **Retry planner wake**. Both work on the original request.
4. Create **variant B** for the presentation. Copy **Link to active incident** into the field profile. The short ID beside the incident title must match in both profiles. Keep the backup video on the presentation laptop.

## Five-minute walkthrough

| Time      | Presenter action                                                                                                                                                                                                                                                                              |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:50 | Open **Robert sector · regional setup and readiness**. Show the mapped road network, dated gauge observation and flood scene. Point out that travel times, demand, staffing, stock and the crossing restriction are exercise inputs. The gauge has no verified local road-impact mapping.     |
| 0:50–1:40 | In **Compare policies**, explain that both objectives protect deadline coverage and worst-case service. Water v1 then considers cost. Leximax considers remaining scenarios' losses before cost. Select **water.leximax.v2** in **Approval objective** and click **Request ranked policies**. |
| 1:40–2:35 | Show the stored objective, initial commands, inspection branch and residual demand. Explain the service and cost tradeoff on this snapshot. Click **Approve policy 1**.                                                                                                                       |
| 2:35–3:25 | Show the reservations. Choose the exercise field operator under **Field personnel** and click **Delegate assignment**.                                                                                                                                                                        |
| 3:25–4:25 | In the field profile select the same incident and click **Refresh operational state**. Click **Acknowledge assignment**. **Start assignment** becomes available.                                                                                                                              |
| 4:25–5:00 | Click **Refresh operational state**, then **Capture handover revision**. Show the acknowledgment, objective, exercise label, input revision and remaining work. Print from the captured handover if needed.                                                                                   |

## Local fallback

The fallback uses the same hosted database, accounts and public frontend. Internet and Supabase access remain necessary.

1. Refresh operational state first. If the run already completed, use its stored policy. For an outstanding job, retain the incident and job. A lease expires after 30 seconds. A worker that loses ownership cannot publish a second result.
2. On the prepared Mac open `~/Library/Application Support/SETU/free-development/Start SETU.command`. Keep it running. Open [operations in local-planner mode](https://setu-development.onrender.com/operations?planner=local), select the same incident, and confirm **Local fallback selected**. To bookmark both settings use `?planner=local&incident=<incident UUID>`.
3. The Mac poller claims pending work. Refresh the existing job. For a fresh incident, click **Request ranked policies** once and follow the same approval and field steps.
4. When the job finishes, open `~/Library/Application Support/SETU/free-development/Stop SETU.command`. Return to the normal operations URL. Use a separate fresh incident for a deliberate hosted warm-up. For a service or network outage affecting the public database, play the saved recording.

## Repeat the browser checks

Use Node from `.node-version`, the locked dependencies, and Playwright Chromium. Supply `SETU_WEB_HOST`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SETU_EXERCISE_ORG` and the two exercise account pairs (`SETU_EXERCISE_EMAIL/PASSWORD`, `SETU_FIELD_EMAIL/PASSWORD`) through the approved environment. `CHROMIUM_PATH` optionally selects an installed browser. Run accounts sequentially when testing sign-out.

```sh
node deploy/staging/warmup.mjs
node deploy/staging/rehearsal.mjs ../demo-evidence/rehearsal --paced
node deploy/staging/rehearsal.mjs ../demo-evidence/backup --record
node deploy/staging/rehearsal.mjs ../demo-evidence/fallback --fallback
```

The verification scripts pin the public staging origin, Supabase project and demonstration tenant. The rehearsal uses fixture variant B, checks server-owned reservations and the worker identity, and verifies the printed acknowledgment. Each output directory holds screenshots and a JSON receipt. Recording adds a WebM. Keep captures outside the repository. The free service can sleep after 15 idle minutes and is subject to workspace quotas. [Render free service limits](https://render.com/docs/free)

## Deployment settings for this exercise

Use the existing static site with `VITE_DEMO_PLANNER_URL=https://setu-demo-planner.onrender.com` in its build environment. The public Supabase URL and publishable key are its only database configuration. The separate free web service is specified in `demo-planner.yaml`. On the database, apply migrations through `202612060001_demo_wake.sql`, then `demo-grants.sql` after provisioning the two exercise users and tenant. Configure the dedicated login password privately. Supply its verified-TLS IPv4 session-pooler DSN as the planner service's secret `SETU_WORKER_DSN`. Install the project's root certificate as Render secret file `db-ca.pem` and use `sslmode=verify-full&sslrootcert=/etc/secrets/db-ca.pem`. Use the exact static-site HTTPS origin for `SETU_WEB_ORIGIN`. Scheduled feeds are off. GET `/health` confirms the process can answer HTTP. Use the authenticated warm-up above to verify the full path.

The bounded timing check used the existing regional harness with the on-demand flag, with the Mac worker stopped and the hosted service already warm:

```sh
python scripts/regional-latency.py --environment hosted --on-demand --requests 50 --concurrency 2 --output ../demo-evidence/hosted-latency.json
```

Supply the same coordinator login and tenant. Set `SETU_EXERCISE_URL` to the public Supabase URL, `SETU_EXERCISE_PUBLIC_KEY` to its publishable key and `SETU_AUTHORIZED_HOST` to the Supabase hostname. This qualification creates one fresh regional incident per request. The presentation warm-up uses one request.

## Commander and field quick start for a supervised pilot

**Commander.** Select the exercise organization and incident. Start at Source watch for provider age and coverage. Use Evidence to compare field descriptions, reported locations, observation times and conflicts. Review each with a rationale. A confirmed change advances the revision. Open **Reassess Robert exercise conditions**, enter residual demand outside existing assignments, confirm crew starting positions and select the exercise crossing scenario. Request and approve the displayed policy. Select an operator from **Field personnel** and delegate. For an observation-conditioned policy, record the supported inspection outcome before starting its conditional assignment.

**Field.** Open the incident link in your own session. Acknowledge, then start the assignment when eligible. Use **Outcome evidence** and **Report progress** or **Report blocker** to notify the commander. Complete with actual water consumed in mL. Keep consumption within the reserved amount. An independent field observation can include coordinates, place, local observation time, an evidence reference and the ID of a conflicting report. Check the outbox for server acceptance after reconnecting.

**Recovery.** The commander records a damage or need assessment, priority and owner. The owner starts the task, records its outcome and resolves it. Review field evidence and reconcile or cancel remaining assignments. A fresh solve or active reservation can prevent closure. Enter a closure summary and confirm only when the team is finished. Download **Export after-action summary** from the closed incident. It contains decisions, source links, assignments, reconciled water, assessments, reports and review history. Exported material is tenant data; share it only with intended exercise participants.

**Five-minute pilot presentation.** Prepare two isolated incidents before the session: one open for approval and one that already has reconciled assignments, reviewed reports and one remaining recovery task. From 0:00–1:00 show source age, mapped locations and exercise assumptions. From 1:00–2:30 request and approve the chosen policy. From 2:30–3:30 delegate, switch profiles and acknowledge. From 3:30–4:30 switch explicitly to the prepared recovery incident, show reconciled stock and resolve its remaining task. From 4:30–5:00 close that exercise and open the after-action export. State which incident each segment uses. The earlier 295.1-second automated measurement covers the handover walkthrough above.

Run `node deploy/staging/pilot.mjs` with the same staging verification environment for the extended exercise lifecycle. The check uses independent authenticated browser contexts and a newly created exercise. It reviews conflicting observations, exercises the planner twice, checks physical and reserved stock, and verifies closure and the exported document.

## Sarseej and Raman’s supervised exercise

Use two browser profiles at [public operations](https://setu-development.onrender.com/operations). For one run, Sarseej can take commander and Raman field. Swap roles on a fresh exercise to try the other perspective. Use the saved exercise accounts. Keep the Mac worker stopped. These values and observations are scripted.

1. **Commander:** select the staging exercise organization. Use **Start a fresh regional exercise → Matched exercise variant A → Create fresh Robert exercise → Warm up planner with one crew**. Wait for the stored v1 result. Create a separate **variant B** and copy **Link to active incident** to the field profile. Verify the same short incident ID. Start a fresh incident on every repeat.
2. **Field:** enter a **Field observation** at the mobile water entrance. Under **Observation location, time and evidence**, enter the place and an exercise notebook reference. Click **Queue report** and wait for **accepted**. For the offline drill, cache the incident online first, go offline, queue another report and reload. Reconnect, sign in again if prompted, click **Synchronize now**, and verify a single accepted report.
3. **Commander:** click **Refresh operational state**. Read the location and timeline, enter a **Review rationale** and click **Accept evidence** or **Reject evidence** on the relevant report. Under **Reassess Robert exercise conditions**, enter **35** remaining people, use the possible 240-second closure, state the exercise basis, confirm crew positions and click **Save revised planning inputs**. Select **water.leximax.v2 → Request ranked policies**. Compare the initial commands, inspection branches and residual demand, then click **Approve policy 1**.
4. **Commander:** for the scripted clear inspection, enter **Observation evidence** and click **Record clear**. Find the assignment whose clear branch includes the **water** action. Choose the field operator under **Field personnel** and click **Delegate assignment**.
5. **Field:** click **Refresh assignments → Acknowledge assignment → Start assignment**. Enter an exercise delay under **Outcome evidence** and click **Report blocker**. Describe resumption and click **Report progress**. Enter the completion evidence, enter **2000** for **Actual water consumed (mL)** and click **Record completion**.
6. **Commander:** refresh, review both new reports and verify **8,000 mL** physical stock. Reassess using **15** remaining people, **Open throughout**, a fresh basis and confirmed available-crew positions. Select **water.v1 → Request ranked policies**. Check that only one crew is eligible while the other remains reserved. Leave the comparison unapproved. On the remaining reserved assignment, enter a stand-down reason, leave consumption at **0**, and click **Cancel assignment**.
7. **Commander:** enter a **Damage or need assessment**, select the field operator as **Recovery owner**, choose **urgent**, and click **Assign recovery task**. **Field:** refresh operational state, click **Start recovery task**, enter a **Recovery outcome** and click **Resolve recovery task**.
8. **Commander:** refresh and wait until the field outcome appears in **Recovery and after-action review**. Capture a handover if desired. Open **Close incident**, enter the summary and click **Confirm incident closure**. Click **Export after-action summary** and open the downloaded JSON. Verify the incident ID, objective, reconciled stock and resolved assessment. If a revision is stale, refresh and review the current state before retrying.

For a founder rehearsal, use the rehearsal evidence type. The [study protocol](../../evaluation/study/protocol.md) and [recording sheet](../../evaluation/study/results-template.csv) are for counterbalanced human sessions. Keep founder and practitioner records separate.

For the separate offline and stale-policy drill, run `node deploy/staging/pilot-offline.mjs` with the same two exercise accounts and staging environment as `pilot.mjs`. This creates a fresh exercise for each run.
