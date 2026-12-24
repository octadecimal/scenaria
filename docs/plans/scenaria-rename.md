# Scenaria rename outside the editor

**Status:** active

Requested on 22 December 2026 after the DNS change and extended on 23 December
to every remaining internal name. Slices 1 and 2 are being built. The other
slices are proposed. Merging this plan builds nothing and authorizes no live
switch. See the [planning index](../plans.md).

**Goal** Contributors and operators see Scenaria in every current name, from
the repository to the running services and stored state. Existing projects and
artwork move with it, and older recovery points can still be restored.

## Why

At `28bfae1` (#129), the editor already used Scenaria for the visible brand,
manifest, icons, CSS root and session broadcast channel. At `4661653`, 442
lines in 86 files outside this plan and seven tracked paths still contain the
old name. Many are contracts between the application, its host, GitHub and
stored state, so they have to change together.

**22 December.** The operations handoff reported Cloudflare proxying
`https://www.scenaria.app` through the locally managed `scenerra` tunnel on the
shared OVHcloud VPS. HTTP upgrades with 301 on the primary host. The exact
apexes `scenaria.app`, `scenerra.com` and `scenerra.app` return 307 and
preserve path and query, which a repeat check with `/healthz?rename=1`
confirmed. Neither old www name was provisioned. Guest CSRF worked. A synthetic
invalid login returned 401 from the new origin and 403 from the old one.

The #128 and #129 master runs refused activation because
[migration 1904](../../libs/migrations/index.ts) changed the database contract.
#130 and later releases have since deployed successfully, so that refusal is
history and no longer blocks this plan.

**23 December.** The public instance reported
`7af777564001d1f24f673b260d06a13723e2d78c`, then
`466165372b58ca9507cc4567044b044bab526922` after #140. The operator confirmed:

- The API and its socket, egress, worker and tunnel units are all active.
- The tunnel sends both `scenerra.com` and `www.scenaria.app` to loopback 3190
  and everything else to a 404.
- `api.env` holds only the origin and session key.
- GitHub issues OIDC subjects with the immutable ID prefix.
- GitHub administration and SSH with sudo are available.

Recheck these facts before each live switch. Two are still unconfirmed:
whether `octadecimal/scenaria` is available, and who can administer the
Tailscale policy.

The 22 December GitHub inventory found a public repository, Pages off,
protected `master` requiring `check` with force pushes disabled, and a
master-only `dev` environment. No repository hooks or GitHub deploy keys were
listed. The SSH key used by Actions is a separate dev secret.

## Decisions

1. On 22 December 2026 the owner requested a dedicated Scenerra to Scenaria
   plan for work outside the UI. UI Revision v2 proceeds independently. It has
   since been completed.
2. On 22 December 2026 the owner confirmed `https://www.scenaria.app` as
   canonical and the redirects from the old addresses.
3. On 23 December 2026 the owner chose to rename "literally everything",
   including all internals, and to move live data. Downtime and signing
   everyone out are acceptable. Restorable backups must be kept. This replaces
   the plan's earlier proposal to retain machine identifiers.
4. On 23 December 2026 the owner chose `octadecimal/scenaria` as the repository
   name. The existing build coordinator operates the switches over SSH and
   GitHub and asks the owner before every one.
5. On 23 December 2026 the owner placed Slice 4 after Slice 3 and asked for
   parallel PRs. The owner allowed automatic dev deployments for the initial
   plan and status updates, Slices 1 and 2, and the closing update.
6. On 23 December 2026 the owner chose one maintenance window after the GitHub
   switch. Runtime, host, storage, session and provider names change together
   in it, and Slice 4 gets no window of its own. The work stays in separate PRs.
   There are no users to protect from downtime. Require one rehearsal, a
   verified backup, retention, rollback and an explicit go-ahead before each
   switch.
7. On 23 December 2026 the owner allowed the build coordinator to merge this
   amendment once it is green and independently challenged, then build slices
   in parallel where safe. Slice merge policies are unchanged.

## Scope

Each current name changes once, with no aliases, dual reads or dual trust. The
new installation is built beside the old one, so the old one stays intact for
rollback until the owner separately approves its removal.

| Boundary | What changes | Slice |
| --- | --- | --- |
| Guidance and packages | Current prose, the edge runbook and private npm names | 1, 2 |
| Repository trust | Repository slug, OIDC subject, workflow guard and receiver provenance check | 3 |
| Runtime and proof settings | `SCENERRA_` application, smoke and proof variables, launchers and journey instructions | 4 |
| Local and test names | The renderer's `Symbol.for` key, temporary directory prefixes, and the `Scenerra-MaterialTrial`, `Scenerra-RedesignTrial` and `Scenerra-RedesignComfy` directories | 5 |
| Disposable hosting | [General templates](../../apps/hosted/README.md), their units, accounts, group, paths, `tag:scenerra-vps`, policy errors and rehearsals, plus the CI `scenerra-chromium` directory | 6 |
| Old state and recovery points | An offline procedure that carries them to the new layout | 7 |
| Sessions | Cookies `__Host-scenerra` and `__Host-scenerra-guest` and the `scenerra-guest` key label | 8 |
| Provider | `scenerra_` upload and output names, their strict checks, fixtures and cleanup guidance | 8 |
| Storage and recovery | `scenerra.sqlite` with its sidecars, and the database object in new [recovery points](../../apps/hosted/recovery.ts) | 9 |
| Shared VPS | Units, drop-in, accounts, group, the nftables table, `/etc`, `/opt` and `/var/lib` trees, the edge directory, the tunnel name and unit descriptions | 10 |
| Delivery | `SCENERRA_DEV_DEPLOY_*` variables and secret, `tag:scenerra-dev-deploy`, the deploy account, sudo policy and helpers, artifact, ZIP and concurrency names, the activation step label and receiver messages | 11 |
| Leftovers | Retired credentials and the final inventory | 12 |

Before each PR, repeat `git grep -inI scenerra` and a case-insensitive
`git ls-files` path search on the current base. Assign every new hit to a slice
or to one of these exceptions, the only old names allowed to remain:

- **History:** other plans' records, dated decisions and measurements,
  mockups, old PR links, Git history, past Actions runs and release provenance.
  Changing them would make the record false.
- **Old public addresses:** `scenerra.com` and `scenerra.app` as redirects
  (Decision 2).
- **Retained copies:** existing recovery points, whose objects cannot be
  rewritten, the old installation and its locked accounts, and old
  `scenerra_` files in ComfyUI. No data is deleted by this plan.
- **Refusals and offline translation:** Slice 4's check that refuses old runtime
  keys, tests proving old names are refused, and Slice 7's input name.
- **This plan.**

The working directories of developer checkouts aren't product names and stay
where they are, because moving them breaks linked worktrees.

## Phases and compatibility

| Phase | Master | Repository trust | Runtime, host and state | Automatic deployment |
| --- | --- | --- | --- | --- |
| Now | Old contract | Old slug only | Old | On |
| Switch 1, Slice 3 | Old contract, new slug | Old slug, then new slug only | Old and still serving | Off until trust is verified |
| Between switches | Old contract | New slug only | Old | On only for an approved commit |
| Merge hold | Partly, then fully renamed | New slug only | Old and still serving | Old and new switches both off |
| Switch 2 window | Fully renamed and frozen | New slug only | Stopped, then new | Old and new switches both off |
| Closed, Slice 12 | Fully renamed | New slug only | New, with the old copy retained | On through the new switch |

These combinations are never valid:

- An old release reading new state, or a new release reading old state. Each
  release knows one database name and one state directory.
- An API and worker from different releases across Switch 2, or with different
  database or artwork roots.
- A release built from only part of the held group.
- Different migration fingerprints across Switch 2. No schema upgrade is
  combined with the rename.
- Both installations running. They share ports 3190 and 3191.

## Slices

Slices 3 and 5 to 11 can start in parallel as soon as the build coordinator picks
them. Only Slice 4 waits, for Slice 3 to merge (Decision 5). The new names in
each slice are the agreed contract, so Slices 8 to 11 don't need each other's
code to begin. Each PR passes its own checks and waits for the owner's testing
before merge.

**Merge hold.** Slices 4, 8, 9, 10 and 11 can't run on the old host. Keep their
PRs open and green until Switch 1 is verified, Slices 5, 6 and 7 are merged and
the owner approves the hold in
[Switch 2](#switch-2-the-hosted-installation). Then merge all five with both
deployment switches off. Only the artifact built from the last one may be
installed. Slice 12 follows a verified Switch 2.

Slice 10 owns `apps/hosted/dev/`, Slice 11 owns `apps/hosted/release/` and
[Plans](../../.github/workflows/plans.yml) after Slice 3, and Slice 6 owns the
general templates. Slices 4 and 9 edit only their own names in those files.
Shared guides are an ordinary merge-order matter: update from master before
merging, and rebase on Slice 1 before touching a guide it changes.

Each slice owns one PR. Run `npm run upshot -- plans check` and
`node tools/check-mockups.mjs` for each. Require the current PR's Plans `check`
and applicable packaged rehearsal.

Every master push can deploy automatically, including Markdown. Confirm the
deployment switches before every merge.

| Merge | When it is safe |
| --- | --- |
| This amendment | It is documentation only, but Decision 5 covered the earlier plan, not this one. The coordinator confirms with the owner that this merge may deploy, or turns deployment off first. |
| Slice 1 | Documentation only. Automatic deployment is allowed by Decision 5. |
| Slice 2 | No runtime name changes. Automatic deployment is allowed by Decision 5. |
| Slice 3 | Only with deployment off and drained. The installed receiver rejects the new slug until it is replaced. |
| Slice 4 | Held. Deployed alone, the API would find none of its settings and fail to start. |
| Slice 5 | The hosted instance uses none of these names. Merge with deployment off or get the owner's approval for that deployment. |
| Slice 6 | The shared VPS doesn't use these templates. Same condition as Slice 5. |
| Slice 7 | Adds a command that no service calls. Same condition as Slice 5. |
| Slice 8 | Held. Deployed alone, it would sign everyone out while the worker kept the old provider names. |
| Slice 9 | Held. Deployed alone, the API could report healthy on a new empty database beside the real one. |
| Slice 10 | Held. Deployed alone, the API would look for a directory the old host doesn't have. |
| Slice 11 | Held. Its workflow expects an account, tag, secret and paths that exist only after Switch 2. |
| Slice 12 | Documentation only. Automatic deployment is allowed by Decision 5 once the owner approves turning on the new switch. |

### Slice 1: Correct current guidance and the edge runbook

- **Status:** merged in #141
- **Merge:** after testing

Current guidance now names Scenaria and gives `https://www.scenaria.app` as
the canonical origin. The [edge runbook](../../apps/hosted/dev/EDGE.md) records
the tunnel routes, redirects, session effects and recovery checks, and the
[release guide](../../apps/hosted/release/README.md) shows the immutable OIDC
subject form.

Rules:

- Call the product Scenaria in current prose. Write unit, path, command, key,
  repository and stored file names as they exist, including `scenerra`.
- Record dated observations in runbooks apart from possible later cleanup.

### Slice 2: Rename the private npm packages

- **Status:** merged in #142
- **Merge:** after testing

Renamed the private root package to `scenaria`, in `package.json` and both
root name entries of `package-lock.json`, and the persistence package to
`@scenaria/persistence`. Nothing selected or imported either package by name,
so no caller changed.

Rules:

- The private npm package names are `scenaria` and `@scenaria/persistence`,
  and both stay private.
- Import persistence by its relative path, `libs/persistence/src/index.ts`.

### Slice 3: Bind release checks to the new GitHub name

- **Status:** proposed

**Outcome** For Decision 4, the release owner prepares one PR changing the exact
`github.repository` guard in [Plans](../../.github/workflows/plans.yml),
the expected repository in [activate.py](../../apps/hosted/release/activate.py),
the synthetic archive in `test_release.py` and the [release runbook](../../apps/hosted/release/README.md).
`package_release.py` continues recording `GITHUB_REPOSITORY` in
`PROVENANCE.json`. Keep the master push, current-head, check, recovery,
environment, digest, order, attempt and migration checks intact.

Keep the following delivery names stable through this switch, so that a failure
has one cause. Slice 11 renames them.

- Repository variable `SCENERRA_DEV_DEPLOY_ENABLED`, dev variables
  `SCENERRA_DEV_DEPLOY_HOST`, `SCENERRA_DEV_DEPLOY_KNOWN_HOSTS`,
  `TS_OIDC_CLIENT_ID`, `TS_OIDC_AUDIENCE` and dev secret
  `SCENERRA_DEV_DEPLOY_SSH_KEY`. Verify names and scopes without exposing values.
- Artifact `scenerra-dev-<sha>-<attempt>`, `scenerra-dev.zip` in packaging,
  upload, digest check, `deploy.sh` and `test-deploy.sh`, and concurrency group
  `scenerra-dev`.
- `tag:scenerra-dev-deploy`, the `scenerra-dev-deploy` account, pinned host
  key, restricted authorized key, `activate` forced command, no-argument sudo
  rule and root-owned helpers under `/usr/local/lib/scenerra-dev`.

**Verify** Add a regression proving the new repository succeeds and old
and unrelated repository provenance fail on fresh activations before any
switch. Same-SHA retries can skip unpacking. Test the workflow guard against
wrong repo, PR, branch, failed recovery and disabled deployment. After build,
run `python3 -B apps/hosted/release/test_release.py`, ShellCheck and
`bash apps/hosted/release/test-deploy.sh`. Require packaging, rollback,
egress and synthetic recovery checks. The PR cannot verify live trust, so
follow [Switch 1](#switch-1-the-github-repository) to merge and verify it.

### Slice 4: Rename application and proof environment variables

- **Status:** proposed
- **Depends on:** Slice 3

**Outcome** The runtime owner replaces `SCENERRA_` with `SCENARIA_` once
for exactly these suffixes (Decision 5). Preserve values, validation, required
settings and optional defaults. Slice 11 renames the Actions
`SCENERRA_DEV_DEPLOY_*` names.

- `ORIGIN`, `SESSION_KEY`, `DEV_GENERATION_USER`, `DATABASE`,
  `ARTWORK_ROOT` and `COMFY_ORIGIN` in API, hosted dev and worker servers,
  diagnostics, service templates, `policy.ts` parser, env examples, hosted
  rehearsal, journey entrypoints and preview.
- `COMFY_ORIGIN` in provider smoke commands and tests, layer proofs,
  `tools/check-concept-recovery.mjs` and current journey instructions.
  Update `BUILD_PROOF` and `PLATE_PROOF` in build and provider tests and
  their guides. Coordinate shared fixtures and the
  [journey report](../journey-verification.md) with the owner of
  [workspace](workspace.md) Slice 22.

Reject stale runtime keys, including optional ones, before opening SQLite
or writing files. Check for their presence without reading them as aliases.
Keep this check after the rename, since a stale artwork root would otherwise
split artwork between two directories without an error.
The general API and worker may default to `<database>.artwork` only when
the root is intentionally omitted. The hosted dev API uses a fixed artwork
path. Require an explicit matching worker root there.

**Verify** Test new-only startup, intentional defaults, missing required
settings and old-only rejection. With valid new required keys and stale
`SCENERRA_ARTWORK_ROOT`, prove startup fails even if both root names are
set, leaving the database and artwork untouched. In a disposable rehearsal,
have the worker produce a new synthetic result, read it through the API,
back it up and reopen it after restore. Check paused and single-user
generation, exact origin and secret redaction. Check proof output in disposable
directories, offline smoke, synthetic entrypoint journeys, network denial
and packaged restore. Run the Slice 2 fast checks. No live provider in CI.

### Slice 5: Rename local and test-only names

- **Status:** proposed

**Outcome** Local tools, tests and the renderer use Scenaria names. Nothing
the hosted instance stores or exchanges changes. The slice covers:

- `Symbol.for('scenaria.sceneRenderer.canvas')`. The key lives only as long as
  a page, so reload open local previews after updating.
- Disposable directory prefixes in tests, smoke tools and recovery staging.
- `Scenaria-MaterialTrial` and `Scenaria-RedesignTrial` defaults in
  [the trial launcher](../../tools/trial-redesign.mjs) and
  `Scenaria-RedesignComfy` in the editor guide.

Add no fallback to an old trial directory. The guide shows how to reopen one
with an absolute `--workspace` path, or how to rename it while the launcher and
its ComfyUI process are stopped. After merge, the operator asks the owner before
renaming the directories on either machine and leaves them in place if a rename
fails.

**Verify** Run lint, typecheck, unit tests, build and the affected browser
tests. Prove a second renderer on the same canvas is still refused. Reopen a
synthetic trial from an old-named directory through `--workspace` and again
after renaming it. Prove a default start creates only the new directory and
leaves an existing old one untouched.

### Slice 6: Rename the disposable hosting templates

- **Status:** proposed

**Outcome** The general hosting templates and their rehearsals use Scenaria for
unit files, accounts, group, `/opt`, `/etc` and `/var/lib` paths, namespaces,
`tag:scenaria-vps`, descriptions, policy errors and the CI Chromium directory.
Update [policy.ts](../../apps/hosted/policy.ts), the guide, `hosted-network.sh`,
the `hosted-rehearsal*` files and the policy tests together. Leave the runtime
variables to Slice 4 and `scenerra.sqlite` to Slice 9.

First confirm that no installed host uses these templates and that the live
tailnet policy doesn't use `tag:scenerra-vps`. Stop and tell the owner if either
is in use. Never apply the dedicated-host firewall to the shared VPS.

**Verify** Require the packaged recovery rehearsal and the disposable network
test. Prove the preflight refuses the old tag, an earlier accept rule and a
missing account. Search the template and rehearsal files for unassigned old
names.

### Slice 7: Carry old state and recovery points to the new layout

- **Status:** proposed

**Outcome** An offline command under `apps/hosted` copies a stopped old state
directory into an empty private directory with the new database name. The
operator uses it for the live move in Switch 2 and for any older recovery point.
The API, worker and backup code never call it. The command must:

- Accept a source and an empty target. Refuse a non-empty target, links or
  special files, a missing `scenerra.sqlite`, or a source with both names.
- Stage a private copy of the database with its WAL and SHM or journal files.
  Open only that copy and use SQLite's backup function to write
  `scenaria.sqlite`. Never rename a database away from its sidecars, because
  committed work can be lost.
- Copy `art/`. Compare artwork digests, schema migrations and per-table row
  counts. Run SQLite integrity and foreign-key checks.
- Write `jobs.disabled` in the target before publishing the database, even when
  the source has none, so no worker can start on an unchecked copy. List queued,
  waiting and running jobs without changing them.
- Publish only after every check passes. Leave the source bytes, ownership and
  modes unchanged.

Document how to restore an old point: check out the pinned last old release in
an isolated directory, use its own restore command on the untouched point, run
the translation, then open the result with the new release while offline.
Actions artifacts expire after 14 days, so the runbook keeps the old release
archive, its digest, SHA and Node version with the retained backup. Restored
work stays disabled. Never replay it automatically. Keep this command while any
old point is retained.

**Verify** On synthetic state from the current release, cover committed work
that exists only in the WAL, history, masks and jobs in every active state.
Prove the copy matches, opens with an API given its path and keeps the worker
unit from starting. Test each refusal, a corrupt database, a missing artwork
file and an interruption before publish. Each must leave the source intact and
no usable-looking target. Rehearse one old-format recovery point through the
whole procedure with the pinned release.

### Slice 8: Rename session cookies and provider files

- **Status:** proposed

**Outcome** The API uses `__Host-scenaria`, `__Host-scenaria-guest` and the
`scenaria-guest` key label, including the rewriting in `tests/live-preview.ts`.
The [provider](../../libs/provider/index.ts) and every wire fixture use
`scenaria_` upload and output names. Keep the strict single-prefix check.
Cleanup guidance names the old prefix only for files created before the switch,
which stay private and are not deleted.

**Changes for members** After Switch 2, everyone signs in again.

**Verify** Prove an old cookie is treated as signed out, guest and signed-in
sessions stay separate, and CSRF and origin checks still hold. Prove an output
with the old prefix, another client's ID or an extra image is rejected. Run the
session, provider and synthetic journey tests.

### Slice 9: Rename the stored database and new recovery objects

- **Status:** proposed

**Outcome** Every current reader and writer uses `scenaria.sqlite` with its
sidecars, including [recovery](../../apps/hosted/recovery.ts), new
`<point>/scenaria.sqlite` objects, both hosting layouts, their guides and the
receiver's check for existing state. Artwork paths, `point.json` and
`jobs.disabled` keep their names. Add no second lookup.

**Verify** Back up and restore a new-format point through the packaged
rehearsal. Prove the new restore refuses an old-format point without partial
output. Prove the receiver refuses `scenaria.sqlite` or any of its sidecars when
no release baseline exists.

### Slice 10: Rename the dev installation

- **Status:** proposed

**Outcome** The [dev files](../../apps/hosted/dev/README.md) define a complete
new installation: `scenaria-dev-*` and `scenaria-tunnel` units with their
descriptions, `scenaria-dev-api` and `scenaria-dev-worker` accounts, the
`scenaria-dev-data` group, the generation drop-in, the `inet scenaria_dev`
table, `/etc/scenaria-edge`, and `scenaria-dev` trees under `/etc`, `/opt` and
`/var/lib`. The hosted dev server uses the matching state and artwork paths.
Loopback ports, sandboxing and the egress rules don't change.

This slice also owns the exact commands for
[Switch 2](#switch-2-the-hosted-installation) and its rollback. Update EDGE.md
from the version Slice 1 merges.

**Verify** Extend the unit tests to the worker, egress and tunnel files so every
account, path, dependency and firewall name refers to the new installation.
Check rendered units with `systemd-analyze verify` and the table with
`nft -c -f` in a disposable environment. Keep the paused-mode and single
listener checks.

### Slice 11: Rename the delivery path

- **Status:** proposed

**Outcome** The receiver, installer, forced command and `deploy.sh` use the
`scenaria-dev-deploy` account and tag, `/usr/local/lib/scenaria-dev`, and Slice
10's directories and API units. [Plans](../../.github/workflows/plans.yml) uses
`SCENARIA_DEV_DEPLOY_*` settings, `scenaria-dev-<sha>-<attempt>`,
`scenaria-dev.zip`, the `scenaria-dev` concurrency group and a new step label.
The `dev` environment, `TS_OIDC_CLIENT_ID` and `TS_OIDC_AUDIENCE` stay. The
release guide says how to provision the renamed secret. Merge after Slice 3 and
keep its repository checks.

**Verify** Run the receiver and deploy script tests, ShellCheck and packaging.
Prove the deploy job is skipped while the new switch is unset, even if the old
one is on. Prove the installer refuses any existing new identity or path, and
activation still rolls back on a failed health check.

### Slice 12: Close the rename

- **Status:** proposed
- **Depends on:** Slice 4, Slice 5, Slice 6, Slice 7, Slice 8, Slice 9, Slice 10, Slice 11

**Outcome** After a verified Switch 2, this documentation-only PR records the
rehearsal and switch results without private details, lists the remaining old
names and completes the plan.

Before merge, the operator gets the owner's approval to set
`SCENARIA_DEV_DEPLOY_ENABLED`. This merge then proves automatic deployment
through the new account, tag, secret and paths.

Once that works, get the owner's approval to revoke the old deploy access:
remove the old key, sudo rule, Tailscale tag and grant, GitHub variables and
secret. Keep the old accounts locked so their IDs aren't reused for files in the
retained copy. Keep the old state, release, configuration and backups. Deleting
any of them needs a separate decision.

**Verify** Match the workflow's artifact, SHA and digest to the installed link.
Prove the old deploy key is refused after revocation. Repeat both repository
searches and check the installed units, accounts, paths, firewall tables, GitHub
settings, tailnet policy and tunnel for old names. The PR lists every remaining
match under one of the exceptions in [Scope](#scope), and any other match blocks
completion. Record the results that follow the merge in the PR conversation.

## Switch 1: the GitHub repository

The coordinator asks the owner before starting (Decision 4). The running
instance keeps serving its old names throughout.

1. **Recheck the release baseline.** Compare installed API, worker, database
   and target migration contracts with the current master artifact. If they
   differ, stop and use
   [the migration runbook](../../apps/hosted/release/README.md#changing-the-database-contract)
   in its own approved change. Never bypass the refusal.
2. **Inventory and freeze.** Verify target availability, repository ID,
   branch protection, required checks, master-only dev environment, deploy
   keys, Apps, webhooks, automation, external consumers and open work. Confirm
   who can change the Tailscale policy, and don't start without them.
   Find callers using the slug in APIs, scripts, checkout URLs, hosted
   Actions and reusable workflow references. Confirm owners can update and
   test them directly. Keep the old slug unused to protect historical links
   and rollback. Never rely on redirects for automation.
   Record rollback settings privately and verify a recovery point or cold copy
   of the current state. Coordinate with active PR owners,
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
   source independently. The ZIP cannot do it. Don't rerun the bootstrap
   installer here or accept both repository identities. Check key restrictions,
   forced command and sudo policy again.
4. **Verify before resuming.** Update remotes per clone and check every
   linked worktree, upstream, PR and integration on both machines. Confirm
   T3 project and thread links and Upshot project and dashboard resolution
   still identify the same checkout. Check each external caller by new slug.
   Preserve local paths and uncommitted work. Test fetch and PR checks
   directly at the new URL. With deployment still off, validate a fresh
   master commit under the new slug and its artifact ID, digest, provenance
   and migration fingerprint. Enable last only for an approved subsequent
   new master SHA, such as Slice 5, 6 or 7. Never use a rerun or already-active
   response to prove the change. Check that exact run, installed link and SHA,
   then repeat Slice 1 checks and verify sign-in, isolation, project history
   and artwork.
5. **On failure** disable and drain again. Keep the last healthy release.
   If the name can safely be restored, reverse the slug, trust, receiver,
   integration and remote changes together and revert the guard via a
   reviewed PR. Otherwise stay disabled and repair forward. Verify the
   previous SHA and access before restoring traffic or automation.

## Switch 2: the hosted installation

Start only after Switch 1 is verified and Slices 5, 6 and 7 are merged. The
coordinator asks the owner twice: before step 1, and again before step 4 with
the rehearsal, backup plan and rollback in hand. The instance keeps running
until step 5.

1. **Merge the held PRs with deployment off.** Turn off
   `SCENERRA_DEV_DEPLOY_ENABLED`, confirm `SCENARIA_DEV_DEPLOY_ENABLED` is unset
   and drain deployments. Both stay off until Slice 12. Merge Slices 4, 8, 9, 10
   and 11 one at a time. Update each remaining PR to the new master and require
   its checks again. Before each merge, recheck that both switches are off.
2. **Fix the final artifact.** Freeze merges after the last held PR. Require that
   master commit's `check` and recovery jobs, then record its artifact ID,
   digest, SHA and provenance and keep a private copy of the archive. Require
   the migration fingerprint to equal the installed one. Never use an artifact
   from a partly merged group. Any later code change means a new artifact and
   another rehearsal.
3. **Rehearse once.** Use that exact artifact on a disposable Ubuntu x64 machine
   with synthetic data. Start from the installed old release and units, with
   active generation and queued, waiting and running jobs. Run steps 4 to 8
   forward, reboot, roll back, and run forward again. Use a synthetic provider,
   interface and tunnel. Prove that no job runs before the marker is removed.
   Correct the runbook and repeat any step that differed.
4. **Prepare beside the old installation.** Recheck the installed state,
   shared-host services, ports, boot settings, log filters, alerts, backup
   schedules and R2 configuration. If the bucket's own name contains the old
   name, plan a new private bucket for new points and keep the old one for
   reading. Find every launcher on both machines that sets an old variable.
   Confirm space for a second copy of state plus the backup. Then:
   - Create the new accounts, group, trees, pinned Node, configuration and
     units. Leave the units disabled. Generate a new session key, so copied
     cookies stop working, and keep the old one with the backup.
   - Run the reviewed bootstrap installer once for the new deploy identity.
   - Create the new GitHub variables and secret. GitHub can't show a stored
     secret, so provision it from the verified original source or an approved
     new key pair. Never try to read the old value back.
   - Add the new deploy tag with only TCP 22 to this VPS and allow the existing
     OIDC identity to use it. Check the backup job and any provider grant for
     old names.
   - Unpack the final artifact with the new receiver's `unpack` into separate
     API and worker copies. Set the first `current` link by hand under the
     lock, because the receiver refuses existing state without a baseline.
5. **Stop and back up.** If R2 backups are configured, take a verified online
   point with the old release first. Stop the old tunnel to close ingress. Let
   the worker settle its current job, then stop the worker, API and socket.
   Confirm no writer remains. Record every queued, waiting and running job. One
   still marked running is uncertain, because its request may have reached the
   provider. Take a private cold copy of the whole state with sidecars, artwork,
   ownership and modes, plus configuration, units and both release targets.
   Restore it into an empty private directory and verify it with the old
   release. Don't continue without a verified copy. Then add `jobs.disabled` to
   the old state, so its worker can't start by accident.
6. **Move.** Run Slice 7's command from the stopped state into a new empty
   directory, then apply the new ownership and modes. Compare project, job and
   artwork inventories. Disable the old units, including at boot. Replace the
   old nftables table with the new one in a single transaction. If the old table
   remains, it blocks the new worker. If it goes while the old worker can run,
   that worker is unrestricted. Leave other tables alone.
7. **Validate before any job runs.** Keep `jobs.disabled` in place and ingress
   closed. Start only the API and socket. Migration fingerprints match, so the
   usual worker-first order for schema changes doesn't apply. Check loopback
   health against the exact SHA, integrity, file access for each account,
   sign-in, project history, artwork, save and reopen. Confirm the API and
   worker use the same database and artwork root. Check that only the new worker
   account can reach the provider.

   Review the recorded jobs with the owner. Pause or cancel queued and waiting
   work they don't want, because the worker takes it as soon as it starts. Never
   retry uncertain work automatically. If the instance was paused before, leave
   the worker off. Otherwise remove the marker, start the worker, run one
   approved synthetic concept and confirm its new file prefix.
8. **Open.** Rename the Cloudflare tunnel
   [in place by ID](https://developers.cloudflare.com/tunnel/reference/useful-commands/),
   keeping its UUID and credential. Never delete it. Confirm the old addresses
   redirect at Cloudflare, then route only `www.scenaria.app` to 3190 with the
   404 fallback. Start the new tunnel unit and check readiness on 3191, public
   health, redirects, an old cookie being signed out, immediate SSE, and an
   owner sign-in. Enable the new units at boot. Point backups at the new state
   and verify one new point. Check the shared host's other services.
9. **Retain.** Keep the old tree, state, configuration, locked accounts and
   verified copy, all private and unused. Update the launchers on both machines.
   Report the result and tell the owner when Slice 12 can start.

**Rollback.** At any failure from step 5 on, stop the new tunnel, worker, API
and socket and disable their units. Preserve the new state separately if it
accepted writes. Replace the new nftables table with the old one before any old
writer starts. Re-enable the old units with their original configuration, state
and release targets, and start the API and socket. Keep `jobs.disabled` in the
old state until its jobs are compared with the new state. A job that is still
queued there may already have run in the new installation, so never let it repeat
automatically. Then start the worker, and the tunnel last. Restore the old
tunnel name and backup schedule if they changed. Check the old SHA, sign-in,
projects, artwork and egress. Apart from the marker, the move only reads the old
state, so it needs no restore unless its checks fail. Use the verified copy then.

Keep both deployment switches off after a rollback, because master no longer
matches the host. Either repair forward and ask for a new window, or revert the
held PRs together through one reviewed PR. Don't reverse Switch 1.

## Considered and set aside

- **Two outages, runtime then host and data.** This isolates failures better but
  leaves a mixed state in between. With no users, the owner chose one window
  (Decision 6).
- **One PR for the whole installation.** It would avoid the merge hold, but it's
  hard to review and stops parallel work. The held PRs each pass their own
  checks, and only their combined artifact is installed.
- **Renaming the old installation in place.** This saves disk space but turns
  rollback into a second migration.
- **Teaching the new release to read old names.** This adds a permanent alias.
  The offline command keeps old points usable without one.
- **Rewriting old recovery points.** Their digests and objects are evidence, and
  the store refuses overwrites. Translate a restored copy instead.

## Risks

- **A deployment during the merge hold** would put part of the rename on the old
  host. Both switches are checked before every held merge. If one deploys
  anyway, stop, restore the previous release and check that no empty
  `scenaria.sqlite` was created beside the real database.
- **A long hold** blocks ordinary deployments. Merge the group only when all
  five PRs are tested and green.
- **The rehearsal can't reproduce Cloudflare, Tailscale or live R2.** Switch 2
  checks those directly, with rollback ready.
- **Private data** stays on the host and in private storage. Keep IDs,
  addresses, keys and account names out of PRs and this plan.
- **Restoring later** follows Slice 7. Restore into empty private storage, keep
  jobs disabled, review uncertain dispatches, and preserve newer writes
  separately before any cutover. Never delete user data.
