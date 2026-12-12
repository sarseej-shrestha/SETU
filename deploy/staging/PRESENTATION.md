# SETU · December 15 presenter cards

**Sarseej Shrestha and Raman**, Computer Science students at Southeastern Louisiana University. Sarseej operates the commander desktop. Raman operates the field profile at phone width. Swap roles on a second rehearsal.

## Set the stage

1. Open [Operations](https://setu-development.onrender.com/operations) in separate profiles. Sign in privately with the saved commander and field accounts. Select the exercise organization. Stop the optional Mac worker. Turn off desktop notifications and password-manager overlays before sharing.
2. Prepare the **recovery checkpoint** first. Create a fresh Robert B and follow steps 2–7 of the [supervised exercise](HACKATHON.md#sarseej-and-ramans-supervised-exercise) through **Assign recovery task**. Leave the final urgent task **open**. Verify both response assignments are completed or cancelled, blocker/progress reports reviewed and 8,000 mL physical stock. Bookmark the incident link in each profile. Label these tabs **Recovery checkpoint**.
3. Warm once on a separate fresh A using **Warm up planner with one crew**. Wait for the saved v1 policy. Leave it unapproved. In new tabs create a fresh Robert B via **Start a fresh regional exercise → Matched exercise variant B → Create fresh Robert exercise**. Open its **Link to active incident** in Raman’s profile. Compare the short IDs. Label these tabs **Response exercise**. Reset always creates new records and leaves old exercises intact.
4. Raman enters “Exercise notebook A: water entrance passable” under **Field observation**. Expand **Observation location, time and evidence**, enter **Place or asset** “Mobile entrance” and reference “Notebook A”. Click **Queue report** and wait for **accepted**. In the incident timeline find its report ID. Enter a second report “Exercise notebook B: crossing disputed”, place “Crossing”, reference “Notebook B” and the first report’s ID under **Conflicting report ID (from timeline)**. Queue it. Sarseej refreshes until both reports are pending review. Do not approve anything on this incident before the talk.
5. Keep a verified closed incident open in a third commander tab, with its export available for the short version. Open the backup MP4 locally and check captions on the projector. Record the response, recovery and closed incident IDs on the presenter sheet. Start timing at the first spoken word.

## Five minutes

| Time | Presenter and clicks | Spoken line |
| --- | --- | --- |
| 0:00–0:40 | Raman shows the two observations in **Evidence**. Sarseej enters **Review rationale**, accepts Notebook A and rejects the disputed report using its own row. Wait for the reviewed states. | **Raman:** “Two people saw different things at this crossing. The location, time and notebook stay with each account.” **Sarseej:** “For this exercise we have a scripted inspection note. We record our reason so the next shift can challenge it.” |
| 0:40–1:35 | Sarseej opens **Reassess Robert exercise conditions**, enters **35**, leaves **Possible closure for 240 seconds**, enters basis “Exercise crew positions and demand checked”, checks the crew-position box and saves. Select **water.leximax.v2 → Request ranked policies**. Read the stored objective and the first policy’s initial commands, clear branch and residual people-hours. | **Sarseej:** “The roads are mapped. Demand, travel time and staffing here are exercise inputs. Two crews share a limited water supply. Both objectives protect coverage and worst-case service. When worst-case service ties, this exercise option compares service in the remaining cases before cost.” |
| 1:35–2:20 | Sarseej clicks **Approve policy 1**, waits for reservations, enters “Scripted crossing inspection: clear” under **Observation evidence**, clicks **Record clear**, then selects Raman’s field account under **Field personnel** on the crew whose clear branch includes water. Click **Delegate assignment**. | **Sarseej:** “A ranked option is a proposal. Approval commits these crews and this water. The clear report determines which follow-up we can carry out.” |
| 2:20–3:20 | Raman clicks **Refresh assignments → Acknowledge assignment → Start assignment**. Enter “Access delayed” and **Report blocker**. Enter “Distribution resumed” and **Report progress**. Enter “Water distribution finished”, **2000** mL actual consumption and **Record completion**. Sarseej refreshes and shows **Resource commitments**. | **Raman:** “I acknowledge the work, flag the interruption, then record what actually happened. The commander can see what is available for the next decision. Starting with 10,000 mL and using 2,000 leaves 8,000 physically on hand.” |
| 3:20–4:15 | Both switch to **Recovery checkpoint**, read its different short ID aloud. Raman clicks **Refresh recovery state → Start recovery task**, enters “Entrance checked; follow-up complete” and clicks **Resolve recovery task**. | **Raman:** “We are switching to a second prepared exercise. Its response is already reconciled. I own the outstanding access check. My outcome tells the next shift why we can resolve it.” |
| 4:15–5:00 | Sarseej clicks **Refresh operational state**. Wait for the resolved outcome. Open **Close incident**, enter “Response reconciled and entrance checked”, click **Confirm incident closure**, wait for **Export after-action summary**, then open the downloaded JSON. | **Sarseej:** “The server checks for outstanding work before it closes the incident. This export links the evidence, decision, quantities and follow-up.” **Raman:** “This was a regional exercise. Independent practitioner timing and field validation are still ahead of us.” |

If the planner is still waking, narrate the actual job state. Refresh and retry the same pending job once. If either checkpoint fails, say which step failed and switch to the captioned recording. Never present a checkpoint or recording as a continuation of the same live incident.

## Ninety seconds

- **0:00–0:25, Raman.** Show the response tab’s two pending observations. “We retain the disagreement and the evidence behind it.” Sarseej enters a rationale and reviews one.
- **0:25–0:55, Sarseej.** Switch explicitly to the **prepared closed exercise**. Click **Export after-action summary**. In the downloaded JSON find the approved objective and assignments. “This second exercise records exactly which policy a commander approved and who carried it out.”
- **0:55–1:30, Raman.** Find `stock_reconciliation`, then `assessments`. Read the consumption and resolved outcome. “Actual use and remaining needs survive the shift change.” Sarseej closes with the exercise assumptions and outstanding practitioner study.

## Questions from the room

| Question | Answer |
| --- | --- |
| Where does this run? | A static React client and an on-demand Python planner run on Render. Supabase provides authentication and PostgreSQL. An authenticated ticket starts a bounded solve. A database lease fences the result. |
| What does the ranking mean? | The planner compares feasible commands, inspection time and conditional follow-up for a declared scenario and route menu. A people-hour measures one person lacking modeled water service for one hour. Reachability, stock and staffed capacity all matter. |
| What evidence supports it? | The map and dated sources establish geography. Exercise assumptions supply the operating conditions. No validated forecast-to-road mapping is available here. The 15% planning target remains unmet on synthetic confirmation. Eight one-input sensitivity checks leave combined uncertainty open. |
| What happens offline or on a slow connection? | A previously opened incident can retain reports locally through reload. Accepted means a server receipt; commander review is separate. Reauthenticate as the same user and synchronize. Approvals require a current server result. Free hosting can sleep. |
| Who can commit resources or close? | The server checks organization, role, incident revision, policy identity and resource availability. Field personnel acknowledge delegated work. Pending work prevents closure. |
| Cost and differentiation? | The current exercise uses free services at $0 recurring base cost, subject to free-tier limits. A coordinator can trace a disputed report through a conditional policy, reservations and actual outcomes. We have no commercial-vendor comparison or practitioner speed claim. |

## Founder rehearsal receipt

Use the [recording sheet](../../evaluation/study/results-template.csv) with evidence type **founder rehearsal**. Record each person's role, variant and short incident IDs in an accompanying dated note. Time first spoken word to visible export, plus planner request to stored ranking and delegation to acknowledgment. Record every hint, wrong click, duplicate, unexpected wait, unreadable phone control or state that looked successful before server confirmation. For each issue note role, action, expected/observed result and revision. Omit account identifiers.

Fail the rehearsal if the wrong incident or crew is selected, a report lacks its receipt, the stored objective differs, stock does not reconcile, closure bypasses unresolved work, the export is missing or five minutes expires. Refresh the affected view, compare incident IDs and server revision, and record the failure. Rehearse again on fresh incidents. Founder runs cannot fill practitioner rows.

## Prepared tabs and backup

The staging check prepared these three separate exercise records. Sign in first. Check the short ID and state before presenting. If someone has advanced an exercise, prepare a fresh one using the instructions above.

- [Response exercise · 9168140c](https://setu-development.onrender.com/operations?incident=9168140c-7ec8-436c-9168-31f7464fc23b) starts with two pending observations.
- [Recovery checkpoint · 4fd9bba4](https://setu-development.onrender.com/operations?incident=4fd9bba4-1d2a-4d22-afa4-161c65bf2624) starts with one urgent open recovery task and zero pending evidence reviews.
- [Closed export · e04d4400](https://setu-development.onrender.com/operations?incident=e04d4400-c316-4075-a97a-3ab2590eb2e0) contains the verified revision 23 export for the shortened talk.

An operator with the staging verification environment can prepare replacements with `SETU_PRESENTATION_CHECKPOINT=response node deploy/staging/pilot.mjs` and `SETU_PRESENTATION_CHECKPOINT=recovery node deploy/staging/pilot.mjs`. Each creates a separate incident. Preserve the returned IDs. Warm on a third, disposable A within five minutes of taking the stage.

The laptop backup is `../demo-evidence/SETU-Dec15-captioned.mp4` relative to the repository. It shows captioned excerpts of one signed-in automated public-origin run. The earlier `SETU-exercise.mp4` remains available. To record again, set `SETU_PRESENTATION_CLIPS` to a new private local directory, leave the checkpoint variable unset, and run `node deploy/staging/pilot.mjs` with the approved staging test environment. Run `python3 deploy/staging/caption-presentation.py CLIP_DIRECTORY NEW_OUTPUT.mp4`. Inspect clips and captions before sharing. The [release receipt](../../evaluation/evidence/pilot-lifecycle/presentation-hosted.json) identifies the tested services and recording checksum.

To roll back this frontend-only release, use Render’s existing SETU static site, manually deploy commit `3461588cee3f124a1c6a9bfe530e28a3b3a431e4`, and check its revision before repeating the isolated lifecycle and offline checks. The planner already runs that commit. This presentation update required no database migration.
