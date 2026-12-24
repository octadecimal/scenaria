# Scenaria rename outside the editor

**Status:** proposed

Requested on 22 December 2026 after the DNS change. Planning only. Merging
this plan starts no slice implementation and grants no authority to change GitHub settings,
deploy, modify a host or move data. See the [planning index](../plans.md).

**Goal** Contributors can install Scenaria and operators can find the correct
browser address and identify exactly which installation, release and recovery
point they are managing. Existing projects, jobs and artwork stay accessible.

## Why

At `28bfae1` (#129), the editor already uses Scenaria for the visible brand,
manifest, icons, CSS root and session broadcast channel. The
[edge guide](../../apps/hosted/dev/EDGE.md) still sends operators to
`scenerra.com`. A case-insensitive search at this revision found 447 lines
in 88 files and seven tracked paths containing the old name. Some identify
real resources or inputs to checks that reject an unexpected release,
session or provider result.

The 22 December operations handoff reports Cloudflare proxies
`https://www.scenaria.app` through the existing locally managed `scenerra`
tunnel on the shared OVHcloud VPS. The new route and the old route coexist
in `/etc/scenerra-edge/config.yml`. The origin in `/etc/scenerra-dev/api.env`
changed. HTTP upgrades with 301 on the primary host. The exact apexes `scenaria.app`,
`scenerra.com` and `scenerra.app` return 307 preserving path and query.
Neither old www name was provisioned. Guest CSRF worked. A synthetic invalid
login returned 401 from the new origin and 403 from the old one.

Repeating the redirect checks with `/healthz?rename=1` preserved the suffix.
Both #128 master run `51015972894` and #129 run `51018299332` refused
activation. On #129, check and recovery passed but `deploy_dev` job
`157516881119` failed at 09:16 UTC with “migration contract changed, manual
maintenance required”. Public HTTPS health still returned 200 at
`81f9e5da306c8351d892f7caa736dd0e1b44ebe7` immediately afterwards.
[Migration 1904](../../libs/migrations/index.ts) adds `worker_jobs.live_steps`
between that release and #129. Recheck the active SHA before release work.

The 22 December GitHub inventory found public `octadecimal/scenerra`, Pages
off, protected `master` requiring `check` with force pushes disabled, and
a master-only `dev` branch rule. Variable and secret names matched the release
guide. No repository hooks or GitHub deploy keys were listed. The SSH key
used by Actions is a separate dev secret. A 404 for `octadecimal/scenaria`
leaves name availability unconfirmed.

GitHub reports both `use_default` and `use_immutable_subject` enabled.
The [release guide](../../apps/hosted/release/README.md) gives a name-only
OIDC subject. The reported prefix includes IDs. Check the exact issued
subject and Tailscale policy before provisioning or changing trust.

## Decisions

1. On 22 December 2026 the owner requested a dedicated Scenerra to Scenaria
   plan for work outside the UI. UI Revision v2 proceeds independently.
2. On 22 December 2026 the owner confirmed `https://www.scenaria.app` as
   canonical and the redirects from the old addresses.

## Proposed scope

Start with current guidance and private package names. Keep existing machine
identifiers where a change would require coordination outside a checkout.
Treat repository and runtime variable renames as separate options. Use a single
exact contract at each step. Add no aliases, dual reads or data migrations
for spelling alone.

Per decision 1, [UI Revision v2](ui-revision-v2.md) owns React, UI copy and
its tests, including Chat and Find (#130) and slices 3–5. Leave the active
[Prompted redesign](prompted-redesign.md) work and [workspace](workspace.md)
21a and 22 recovery and journey work with their owners. Recheck open PRs
and owners at integration. Preserve other plans, dated decisions, mockups,
historical measurements, old PR links and release provenance.

Before each PR, repeat `git grep -inI scenerra` and a case-insensitive
`git ls-files` path search on the current base. Classify new hits and
check consumers. Report remaining matches by purpose. The following
contracts stay in place unless separately planned and approved.

| Boundary | Retained identifiers and consumers |
| --- | --- |
| Sessions | [API cookies](../../apps/api/http.ts) `__Host-scenerra` and `__Host-scenerra-guest`, guest key derivation label `scenerra-guest`, preview cookie rewriting in `tests/live-preview.ts` and assertions in `tests/jobs.test.ts`. Host-only cookies stay with the issuing host. Keep exact origin checks and expect fresh sign-in on the new host. |
| Provider and local state | [Provider](../../libs/provider/index.ts) `scenerra_` upload and output correlation, strict filename validation, fake endpoints, journey and material wire fixtures, and private cleanup rules. Keep `Scenerra-MaterialTrial` and `Scenerra-RedesignTrial` defaults in `tools/trial-redesign.mjs`, documented ComfyUI paths, disposable test prefixes and the renderer's `Symbol.for('scenerra.sceneRenderer.canvas')` reservation across reloads. Never move a trial directory or rewrite a queued job. |
| Shared VPS | [Dev units](../../apps/hosted/dev/README.md) for the API, socket, worker, egress and tunnel, generation drop-in, API and worker UIDs, data group, nftables `scenerra_dev`, `/etc/scenerra-edge` and `/etc`, `/opt`, `/var/lib` trees under `scenerra-dev`. Preserve independent `current` and `worker` targets and paused mode. Verify installed state before relying on optional units. |
| Recovery | `scenerra.sqlite`, WAL, SHM, journal, `art/`, `jobs.disabled`, receiver baseline checks and [recovery](../../apps/hosted/recovery.ts) object names including `<point>/scenerra.sqlite`, artwork and `point.json`. Keep old points readable. Verify actual backup schedules, private R2 configuration, ACLs and restore evidence separately. |
| Disposable hosting | [General templates](../../apps/hosted/README.md), `scenerra-api`, `scenerra-worker`, `scenerra-data`, paths under `scenerra`, `tag:scenerra-vps`, effective grant, iptables preflight, network and packaged rehearsal scripts and synthetic bucket. Never apply the dedicated-host firewall to the shared VPS. |
| Operational labels | Defer the Plans activation step label, systemd `Description` fields, `policy.ts` error and release receiver messages until the release owner checks log filters, alerts and installed copies. Keep workflow, unit and command identifiers intact. |

## Slices

Slices 1 and 2 can start together once authorized. Slices 3 and 4 can be
tested independently after their respective decisions. Integrate shared
runbook edits in order, keeping examples aligned with the selected contracts.
Use separate change windows. Each slice owns one PR. Run
`npm run upshot -- plans check` and `node tools/check-mockups.mjs` for each.
Require the current PR's Plans `check` and applicable packaged rehearsal.
Every master push, including Markdown, can trigger deployment. Before any
merge confirm the deploy switch and coordinate a hold with the operator
if deployment is outside the approved window.

### Slice 1: Correct current guidance and the edge runbook

- **Status:** in progress
- **Merge:** after testing

Picked for a build by the user on 2026-12-23.

**Outcome** The documentation owner updates current product references in
the root README, contributor guide, design introduction and hosted dev
and release guides. In `apps/editor/live/README.md` and
`libs/provider/README.md`, coordinate with the UI and provider owners and
edit only current prose such as the preview link text, checkout name and
upload description. Preserve trial paths, `scenerra_` filenames and all
UI assets and copy.

For decision 2 show `SCENERRA_ORIGIN=https://www.scenaria.app` in the dev
README. In EDGE.md cover
the dedicated tunnel to loopback 3190, retained route and 404 fallback,
redirect matrix, session implications and recovery checks. Distinguish the
observed configuration from desired future cleanup. Correct the release
guide's [immutable OIDC subject](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims)
example for the current slug with ID placeholders. Keep actual unit names,
paths, commands and configuration keys. No DNS, trust, route or server edits.

**Verify** Walk through fresh setup and rollback from the links. Compare the
examples with the handoff, dev units and current GitHub metadata. Require
exact-host TLS, path and query preservation, HTTP upgrade, connector
readiness on 3191, loopback
and public `/healthz` matching the installed SHA, guest session and the
401/403 distinction in the operator checklist. Reserve authenticated
sign-in, immediate SSE, save and reopen for an approved test account.

### Slice 2: Rename the private npm packages

- **Status:** in progress
- **Merge:** after testing

Picked for a build by the user on 2026-12-23.

**Outcome** The package owner changes `scenerra` to `scenaria` in
`package.json` and both root name entries in `package-lock.json`, and
`@scenerra/persistence` to `@scenaria/persistence` in the separate private
`libs/persistence/package.json`. Keep both private. Check for new callers,
package selectors and external scripts before switching. Preserve the
dependency graph, versions, integrity hashes and relative imports.

**Verify** On Node 24 and npm 11 run `npm ci`, inspect the two names and
the lock diff, then lint, typecheck, run unit tests and build. Verify the
packaged Linux smoke and recovery rehearsal in CI. No publication.

### Slice 3: Bind release checks to the proposed GitHub name

- **Status:** proposed
- **Gates:** Owner selects a repository rename to `octadecimal/scenaria` and confirms the operator responsible for the cutover.

**Outcome** The release owner prepares one PR changing the exact
`github.repository` guard in [Plans](../../.github/workflows/plans.yml),
the expected repository in [activate.py](../../apps/hosted/release/activate.py),
the synthetic archive in `test_release.py` and the [release runbook](../../apps/hosted/release/README.md).
`package_release.py` continues recording `GITHUB_REPOSITORY` in
`PROVENANCE.json`. Keep the master push, current-head, check, recovery,
environment, digest, order, attempt and migration checks intact.

Keep the following delivery names stable through the switch.

- Repository variable `SCENERRA_DEV_DEPLOY_ENABLED`, dev variables
  `SCENERRA_DEV_DEPLOY_HOST`, `SCENERRA_DEV_DEPLOY_KNOWN_HOSTS`,
  `TS_OIDC_CLIENT_ID`, `TS_OIDC_AUDIENCE` and dev secret
  `SCENERRA_DEV_DEPLOY_SSH_KEY`. Verify names and scopes without exposing values.
- Artifact `scenerra-dev-<sha>-<attempt>`, `scenerra-dev.zip` in packaging,
  upload, digest check, `deploy.sh` and `test-deploy.sh`, concurrency group
  `scenerra-dev`, and packaged recovery's `scenerra-chromium` directory.
- `tag:scenerra-dev-deploy`, the `scenerra-dev-deploy` account, pinned host
  key, restricted authorized key, `activate` forced command, no-argument sudo
  rule and root-owned helpers under `/usr/local/lib/scenerra-dev`.

**Verify** Add a regression proving the new repository succeeds and old
and unrelated repository provenance fail on fresh activations before any
switch. Same-SHA retries can skip unpacking. Test the workflow guard against
wrong repo, PR, branch, failed recovery and disabled deployment. After build,
run `python3 -B apps/hosted/release/test_release.py`, ShellCheck and
`bash apps/hosted/release/test-deploy.sh`. Require packaging, rollback,
egress and synthetic recovery checks. The PR cannot verify live trust.

### Slice 4: Rename application and proof environment variables

- **Status:** proposed
- **Gates:** Owner selects the runtime rename and an operator confirms control of all launchers and a coordinated maintenance window.

**Outcome** The runtime owner replaces `SCENERRA_` with `SCENARIA_` once
for exactly these suffixes. Preserve values, validation, required settings
and optional defaults. Keep Actions `SCENERRA_DEV_DEPLOY_*` names unchanged.

- `ORIGIN`, `SESSION_KEY`, `DEV_GENERATION_USER`, `DATABASE`,
  `ARTWORK_ROOT` and `COMFY_ORIGIN` in API, hosted dev and worker servers,
  diagnostics, service templates, `policy.ts` parser, env examples, hosted
  rehearsal, journey entrypoints and preview. Keep dev API paths fixed.
- `COMFY_ORIGIN` in provider smoke commands and tests, layer proofs,
  `tools/check-concept-recovery.mjs` and current journey instructions.
  Update `BUILD_PROOF` and `PLATE_PROOF` in build and provider tests and
  their guides. Coordinate shared fixtures with the journey owners.

Reject stale runtime keys, including optional ones, before opening SQLite
or writing files. Check for their presence without reading them as aliases.
The general API and worker may default to `<database>.artwork` only when
the root is intentionally omitted. The hosted dev API always uses
`/var/lib/scenerra-dev/art`. Require an explicit matching worker root there.

**Verify** Test new-only startup, intentional defaults, missing required
settings and old-only rejection. With valid new required keys and stale
`SCENERRA_ARTWORK_ROOT`, prove startup fails even if both root names are
set, leaving the database and artwork untouched. In a disposable rehearsal,
have the worker produce a new synthetic result, read it through the API,
back it up and reopen it after restore. Check paused and single-user
generation, exact origin and secret redaction. Check proof output in disposable
directories, offline smoke, synthetic entrypoint journeys, network denial
and packaged restore. Run the Slice 2 fast checks. No live provider in CI.

**Changes for members** A separately approved switch briefly takes the
instance offline. Sessions and saved projects should survive on the same host.

**Operator handoff** Resolve the migration baseline separately as in step 1
below. Disable and drain deployments before merge. Keep them
off after merge because API activation alone leaves the worker unchanged.
Follow the maintenance safeguards below. Stage reviewed API and independently
pinned worker builds with matching migration fingerprints and protected
copies of `api.env`, `generation.env`, `provider.env` and affected units.
Verify local launchers on both machines. Before starting either writer,
compare effective database and artwork paths for API, worker and backup
against the existing state. Stop on any mismatch. Switch the complete set while
stopped under the deployment lock. Reload systemd. Keep paused installations
paused. Otherwise start the verified worker first, then API and socket.
Check SHA, sessions, permissions, generation gate, egress and reopen before
restoring traffic. On failure stop both, restore prior env files, units and
both release targets together and recheck. Hold deployment until the active
configuration and next master artifact agree.

## Proposed operator sequence for Slice 3

These actions sit outside the PR. Obtain separate authorization for the
repository rename, external configuration, host work and deployment.

1. **Resolve the release baseline first.** Have the operator compare
   installed API, worker if enabled, database and target migration contracts.
   Resolve divergence in a separate approved maintenance window using
   [the migration runbook](../../apps/hosted/release/README.md#changing-the-database-contract).
   Never bypass the refusal or combine a schema upgrade with the rename.
2. **Inventory and freeze.** Verify target availability, repository ID,
   branch protection, required checks, master-only dev environment, deploy
   keys, Apps, webhooks, automation, external consumers and open work.
   Find callers using the slug in APIs, scripts, checkout URLs, hosted
   Actions and reusable workflow references. Confirm owners can update and
   test them directly. Keep the old slug unused to protect historical links
   and rollback. Never rely on redirects for automation.
   Record rollback settings privately. Coordinate with active PR owners,
   freeze unrelated merges, disable deployments and drain queued and running jobs,
   approvals and SSH sessions. Confirm the receiver lock is free.
3. **Switch trust with deployment off.** Merge the reviewed Slice 3 PR
   under the old name with the owner's approval. Let that run finish and
   discard it as a deployment candidate. Rename the same repository. Verify
   its ID and protections again. Verify the issuer, audience and exact
   subject at each end. Expect
   `repo:octadecimal@<owner-id>/scenerra@<repo-id>:environment:dev`
   to become `repo:octadecimal@<owner-id>/scenaria@<repo-id>:environment:dev`
   with unchanged IDs. Stop on a mismatch. Replace the old Tailscale
   binding without wildcards. Verify effective grants allow the deploy tag only
   TCP 22 to this VPS. Replace the installed root receiver from reviewed
   source independently. The ZIP cannot do it. Never rerun the bootstrap
   installer or accept both repository identities. Check key restrictions,
   forced command and sudo policy again.
4. **Verify before resuming.** Update remotes per clone and check every
   linked worktree, upstream, PR and integration on both machines. Confirm
   T3 project and thread links and Upshot project and dashboard resolution
   still identify the same checkout. Check each external caller by new slug.
   Preserve local paths and uncommitted work. Test fetch and PR checks
   directly at the new URL. With deployment still off, validate a fresh
   master commit under the new slug and its artifact ID, digest, provenance
   and migration fingerprint. Enable last only for an approved subsequent
   new master SHA. Never use a rerun or already-active response to prove
   the change. Check that exact run, installed link and SHA, then repeat
   Slice 1 checks and verify sign-in, isolation, project history and artwork.
5. **On failure** disable and drain again. Keep the last healthy release.
   If the name can safely be restored, reverse the slug, trust, receiver,
   integration and remote changes together and revert the guard via a
   reviewed PR. Otherwise stay disabled and repair forward. Verify the
   previous SHA and access before restoring traffic or automation.

## Risks

Any later host or data move needs its own plan. Apply these safeguards
to release maintenance too. If authorized and configured, take and verify
an online private R2 point while SQLite is open and both WAL and SHM are
readable. For the separate cold backup, close this installation's ingress,
drain pending work, stop the worker gracefully and stop the API and socket.
Confirm no writers remain. Preserve release links and a private consistent
copy of the whole state, including sidecars, artwork, ownership and modes.
Rehearse restore into empty private
storage with matching binaries. Check SQLite integrity and foreign keys,
permissions under each service UID, account isolation, current and historical
artwork, blocked generation and egress. Revoke stale sessions on restore.
Keep restored jobs disabled and review uncertain dispatches. On failure
preserve new writes separately,
restore the verified old state with matching binaries, reconcile writes and
repeat health and access checks before reopening. Never delete user data.
