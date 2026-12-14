# Public submission demo

Sarseej Shrestha and Raman · Southeastern Louisiana University.

Permanent entry https://setu-development.onrender.com/demo. Private accounts use /operations. The static entry renders before the free planner wakes. Visitors receive a two-hour exercise controlled by a random token in sessionStorage. No password or account form is required.

The server creates one synthetic principal and tenant per token. The public interface overrides organization and incident IDs, allows only named lifecycle commands, and applies existing authorization and policy checks. Role switching affects only this synthetic principal. Each session permits two resets, six solves and 100 modifying commands. Requests are capped at 12 kB. At most 200 sessions can exist. New starts remove expired public sandbox records in bounded batches. Administrators can run SELECT setu_private.cleanup_public_demos() to clear expired disposable records. Keep each session token private to its browser tab.

OpenStreetMap supplies the Melamchi geography. Travel, demand, staffing and inspection reliability are exercise assumptions. Reports retain uncertainty until an inspection is recorded. A solve snapshot records the reviewed revision. This public exercise selects leximax priorities explicitly. The authenticated default remains v1.

The public /demo-backup.mp4 is the captioned December presentation recording, about 40 seconds, associated with frontend 16d6c6b and planner 3461588. Future replacement recordings should use versioned filenames. The recording is labeled as a fallback.

## Publishing and rollback

Use release/december-2026. Automatic deployment is off. Commit and push verified work, then run render deploys create srv-dcah3e5g1s2s73b3la6g --commit FULL_SHA --confirm. Check render deploys list srv-dcah3e5g1s2s73b3la6g --confirm -o json for the live commit, then verify /demo in a fresh browser. Changes become public after successful deployment. Failed builds retain the last live deployment.

The provider rewrite /demo to /index.html preserves the URL. Vite assets use content hashes. The service worker does not intercept /demo navigation, so a refresh requests the current shell. The protected operations service worker activates after older tabs close. Preserve site storage to retain queued reports.

Rollback by redeploying the previous verified frontend commit. Use 83a66d1 for protected-only staging. Revoke anon execute on public.public_demo(uuid,text,jsonb) to stop public commands while retaining private records. The additive migration may remain installed. Restore the private prechange dump in an isolated stack for investigation. Planner 1de0a88 needs no deployment for this feature.

The submission snapshot and recording hash are recorded in verification.json. Ability to update this address does not establish organizer permission to change judged materials after the deadline.
