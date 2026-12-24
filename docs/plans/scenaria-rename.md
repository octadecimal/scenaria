# Scenaria rename outside the editor

**Status:** active

Requested on 22 December 2026 after the DNS change and extended on 23 December
to every remaining internal name. Slices 1 and 2 are merged. The other slices
are proposed and merge on green when picked. Merging this plan authorizes no
deployment or live switch. See the [planning index](../plans.md).

**Goal** Contributors and operators see Scenaria in every current name, from
the repository to the running services and stored state. Existing projects and
artwork move with it, and older recovery points can still be restored.

## Why

At `28bfae1` (#129), the editor already used Scenaria for the visible brand,
manifest, icons, CSS root and session broadcast channel. At `2967ef9`, after
Slices 1 and 2, 439 lines in 82 files outside this plan and seven tracked paths
still contain the old name. Many are contracts between the application, its
host, GitHub and stored state, so they have to change together.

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

Recheck these facts before each live switch. Confirm repository name
availability and Tailscale administration before Switch 1. Confirm off-host
Cloudflare administration and any required R2 access before Switch 2.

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
   in parallel where safe. Decision 8 later set the slices' merge policy.
8. On 23 December 2026, after testing Slices 1 and 2, the owner said "tested,
   merge both, MERGE ALL ON GREEN". Slices 3 to 12 merge on green. The build
   coordinator handles those merges. This changes neither the holds nor the
   go-ahead that Decisions 4 and 6 require before each live switch.

## Scope

Each current name changes once, with no aliases, dual reads or dual trust in
the repository slug or deploy tag. The new installation is built beside the old
one, so the old one stays intact for rollback until the owner separately
approves its removal. Until Slice 12, both restricted deploy accounts exist on
the host, but the switches keep the workflow from using either.

| Boundary | What changes | Slice |
| --- | --- | --- |
| Guidance and packages | Current prose, the edge runbook and private npm names, now merged | 1, 2 |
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
| Leftovers | Current guidance no other slice owns, retired credentials, future checkout names and the final inventory | 12 |

Before each PR, repeat `git grep -inI scenerra` and a case-insensitive
`git ls-files` path search on the current base. Assign every new hit to a slice
or to one of these exceptions, the only old names allowed to remain:

- **History:** other plans' records, dated decisions and measurements,
  mockups, old PR links, Git history, past Actions runs and release provenance.
  Changing them would make the record false.
- **Old public addresses:** `scenerra.com` and `scenerra.app` as redirects
  (Decision 2), and the tunnel's retained `scenerra.com` route. The
  [edge runbook](../../apps/hosted/dev/EDGE.md) requires separate authorization
  to remove that route, and this plan doesn't ask for it.
- **Retained copies:** existing recovery points, whose objects cannot be
  rewritten, the old installation and its locked accounts, and old
  `scenerra_` files in ComfyUI. No data is deleted by this plan.
- **Refusals and offline translation:** Slice 4's check that refuses old runtime
  keys, tests proving old names are refused, and Slice 7's input name.
- **This plan.**
- **Active developer checkouts:** their directories stay until the work in them
  ends (Slice 12).

## Phases and compatibility

Two repository variables control automatic deployment. The old switch is
`SCENERRA_DEV_DEPLOY_ENABLED`. Slice 11 replaces it with
`SCENARIA_DEV_DEPLOY_ENABLED`. "Drained" means no `deploy_dev` job is queued,
running or awaiting approval, no deploy SSH session is open and the receiver
lock is free.

| Phase | Master | Repository trust | Runtime, host and state | Automatic deployment |
| --- | --- | --- | --- | --- |
| Before Switch 1 | Old contract | Old slug only | Old | Off unless deployment is approved |
| Switch 1, Slice 3 | Old contract, new slug | Old slug, then new slug only | Old and still serving | Old switch off until trust is verified |
| Between switches | Old contract | New slug only | Old | Old switch off after one verified deployment |
| Merge hold lifted | Partly, then fully renamed | New slug only | Old and still serving | Old switch off, new switch unset |
| Switch 2 window | Fully renamed and frozen | New slug only | Stopped, then new | Old switch off, new switch unset |
| Closed, Slice 12 | Fully renamed | New slug only | New, with the old copy retained | New switch on |

These combinations are never valid:

- An old release reading new state, or a new release reading old state. Each
  release knows one database name and one state directory.
- An API and worker from different releases across Switch 2, or with different
  database or artwork roots.
- Installing a release built from only part of the held group.
- Different migration fingerprints across Switch 2. No schema upgrade is
  combined with the rename.
- Both installations running. They share ports 3190 and 3191.
- Two repository slugs or two deploy tags trusted at once.

## Slices

Slices 1 and 2 are merged. Slices 3 and 5 to 11 can start in parallel as soon as
the build coordinator picks them. Slice 4 waits for Slice 3 to merge
(Decision 5). Slice 12 closes the work after the other slices land and the
host is verified. Slices 8 to 11 can start against the names agreed here.

Every remaining slice merges on green (Decision 8), handled by the build
coordinator. On green is not a blind auto-merge: the conditions in the table
below and the holds in Slices 3, 4 and 8 to 12 still apply, and it authorizes no
deployment or live switch.

Slice 10 owns `apps/hosted/dev/`, Slice 11 owns `apps/hosted/release/` and
[Plans](../../.github/workflows/plans.yml) after Slice 3, and Slice 6 owns the
general templates. Slices 4, 9 and 10 change parts of the same lines in the dev
files. Until they are integrated, each tests only the part it owns: variable
names in Slice 4, the database file name in Slice 9, and directories, accounts
and units in Slice 10. They merge in the order 4, 8, 9, 10, 11. Each later PR
updates the shared lines and their assertions when it is refreshed from master.
Slice 11 merges last and proves the complete combination.

Each slice updates the current guidance for the names it changes. Each owns one
PR. Run `npm run upshot -- plans check` and `node tools/check-mockups.mjs` for
each. Require the current PR's Plans `check` and applicable packaged rehearsal.

Every master push can deploy automatically, including Markdown. Check both
switches before every merge. For the amendment and Slices 5 to 7, keep
deployment off unless the owner has authorized that automatic deployment.
Use two compatible green merges for the post-rename checks in Switch 1.
Reviewed runbook updates can supply those commits if Slices 5 to 7 have landed.

| Merge | Conditions |
| --- | --- |
| This amendment | On green, by the build coordinator (Decision 7), under the deployment rule above. Documentation only. |
| Slices 1 and 2 | Merged. Automatic deployment was allowed by Decision 5. |
| Slice 3 | Held for the approved Switch 1, with the old switch off and drained. The installed receiver rejects the new slug until it is replaced. |
| Slice 4 | Held for Switch 2. Deployed alone, the API would find none of its settings and fail to start. |
| Slice 5 | On green under the deployment rule above. No change to the hosted storage or protocol. |
| Slice 6 | Same as Slice 5. The shared VPS doesn't use these templates. |
| Slice 7 | Same as Slice 5. It adds a command that no service calls. |
| Slice 8 | Held for Switch 2. Deployed alone, it would sign everyone out while the worker kept the old provider names. |
| Slice 9 | Held for Switch 2. Deployed alone, the API could report healthy on a new empty database beside the real one. |
| Slice 10 | Held for Switch 2. Deployed alone, the API would look for a directory the old host doesn't have. |
| Slice 11 | Held for Switch 2 and merged last. Its workflow expects an account, tag, secret and paths that don't exist earlier. |
| Slice 12 | Held for a verified Switch 2. Its automatic deployment is allowed by Decision 5 once the owner approves turning on the new switch. |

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

- **Status:** in progress
- **Merge:** on green

Picked for a build by the user on 2026-12-23.

**Merge hold** Don't merge on green checks alone or enable auto-merge. Wait until
the owner approves [Switch 1](#switch-1-the-github-repository),
`SCENERRA_DEV_DEPLOY_ENABLED` is off and deployments are drained.

**Outcome** For Decision 4, the release owner prepares one PR changing the exact
`github.repository` guard in [Plans](../../.github/workflows/plans.yml),
the expected repository in [activate.py](../../apps/hosted/release/activate.py),
the synthetic archive in `test_release.py` and the [release runbook](../../apps/hosted/release/README.md).
`package_release.py` continues recording `GITHUB_REPOSITORY` in
`PROVENANCE.json`. Keep the master push, current-head, check, recovery,
environment, digest, order, attempt and migration checks intact. Update the
repository naming note in `AGENTS.md`.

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
switch. Same-SHA retries can skip unpacking. No test covers the workflow guard
yet. Add one to CI that reads the checked-in `deploy_dev` condition, not a copy,
and evaluates it for the right case and for a wrong repository, pull request,
wrong branch, failed check, failed recovery and switch that is off. After build,
run `python3 -B apps/hosted/release/test_release.py`, ShellCheck and
`bash apps/hosted/release/test-deploy.sh`. Require packaging, rollback,
egress and synthetic recovery checks. The PR cannot verify live trust, so
follow [Switch 1](#switch-1-the-github-repository) to merge and verify it.

### Slice 4: Rename application and proof environment variables

- **Status:** in progress
- **Merge:** on green
- **Depends on:** Slice 3

Picked for a build by the user on 2026-12-23.

**Merge hold** Don't merge on green checks alone or enable auto-merge. Wait until
the owner approves the [Switch 2](#switch-2-the-hosted-installation) window,
`SCENERRA_DEV_DEPLOY_ENABLED` is off, `SCENARIA_DEV_DEPLOY_ENABLED` is unset,
deployments are drained and the combined held group passes its tests. Then
update this PR from master, require its checks again and merge it in its turn.
Install only the final artifact built after Slice 11 merges.

**Outcome** The runtime owner replaces `SCENERRA_` with `SCENARIA_` once
for exactly these suffixes (Decision 5). Preserve values, validation, required
settings and optional defaults. Slice 11 renames the Actions
`SCENERRA_DEV_DEPLOY_*` names.

- `ORIGIN`, `SESSION_KEY`, `DEV_GENERATION_USER`, `DATABASE`,
  `ARTWORK_ROOT` and `COMFY_ORIGIN` in API, hosted dev and worker servers,
  diagnostics, service templates, `policy.ts` parser, env examples, hosted
  rehearsal, journey entrypoints and preview.
- `COMFY_ORIGIN` in provider smoke commands and tests, layer proofs,
  `tools/check-concept-recovery.mjs` and the current setup and checklist in the
  journey report. Its dated results stay as written.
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
and packaged restore. Run lint, type checking, unit tests and the build.
Keep live providers out of CI.

### Slice 5: Rename local and test-only names

- **Status:** in progress
- **Merge:** on green

Picked for a build by the user on 2026-12-23.

**Outcome** Local tools, tests and the renderer use Scenaria names. Nothing
the hosted instance stores or exchanges changes. The slice covers:

- `Symbol.for('scenaria.sceneRenderer.canvas')`. The key lives only as long as
  a page, so reload open local previews after updating.
- Disposable directory prefixes in tests, smoke tools and recovery staging.
- `Scenaria-MaterialTrial` and `Scenaria-RedesignTrial` defaults in
  [the trial launcher](../../tools/trial-redesign.mjs) and
  `Scenaria-RedesignComfy` in the editor guide.

Add no fallback to an old trial directory. The guide shows how to reopen one
with an absolute `--workspace` path. To carry one over, stop the launcher and its
ComfyUI process, copy the directory to a new private one with the new name,
compare the files and open the copy. Never rename it in place. Keep the original
as the backup. The operator does this on both machines in Switch 2.

**Verify** Run lint, typecheck, unit tests, build and the affected browser
tests. Prove a second renderer on the same canvas is still refused. Reopen a
synthetic trial from an old-named directory through `--workspace` and from a
verified copy with the new name. Prove a default start creates only the new
directory and leaves an existing old one untouched.

### Slice 6: Rename the disposable hosting templates

- **Status:** in progress
- **Merge:** on green

Picked for a build by the user on 2026-12-23.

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

- **Status:** in progress
- **Merge:** on green

Picked for a build by the user on 2026-12-23.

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
  the source has none, so no worker can start on an unchecked copy.
- After the comparison, apply the job handling that recovery already uses to the
  copy: pause queued and waiting jobs and mark running ones interrupted. A
  copied running job would otherwise stay stuck, because the worker only takes
  queued and waiting work. Report every job changed.
- Publish only after every check passes. Leave the source bytes, ownership and
  modes unchanged.

Document how to restore an old point. Run the archived old release's restore
command on the untouched point, translate the result, then open it with the
new release while offline. Check coverage of every retained format. If the
last old reader cannot restore one, retain its matching reader and verify
the offline upgrade on a copy before switching. Actions artifacts expire
after 14 days, so Switch 2 archives that release before the first held merge.
Restored work stays disabled. Never replay it automatically. Keep this command
while any old point is retained.

**Verify** Check in a small synthetic old-layout fixture with artwork, committed
work only in the WAL, history, masks, jobs in every state and its expected
digests. It keeps the old name as data, so Slice 9 can't change it. Prove the
copy matches before job handling and the worker takes nothing afterward. An
interrupted job needs an acknowledged retry and a paused one an explicit resume.
Test each refusal, a corrupt database, a missing artwork file and an
interruption before publish. Each must leave the source intact and no
usable-looking target. The archived old reader and the final new build don't
exist yet, so Switch 2's rehearsal proves the whole chain with both.

### Slice 8: Rename session cookies and provider files

- **Status:** merged in #145
- **Merge:** on green

**Merge hold** Don't merge on green checks alone or enable auto-merge. Wait until
the owner approves the [Switch 2](#switch-2-the-hosted-installation) window,
`SCENERRA_DEV_DEPLOY_ENABLED` is off, `SCENARIA_DEV_DEPLOY_ENABLED` is unset,
deployments are drained and the combined held group passes its tests. Then
update this PR from master, require its checks again and merge it in its turn.
Install only the final artifact built after Slice 11 merges.

Renamed the API session cookies to `__Host-scenaria` and
`__Host-scenaria-guest` with the `scenaria-guest` HKDF key label, updated the
cookie rewriting in `tests/live-preview.ts`, and switched
[the provider](../../libs/provider/index.ts), its wire fixtures, and cleanup
guidance to `scenaria_` upload and output names. Added regression tests proving
old cookies are treated as signed out and outputs with the old prefix, another
client's ID, or an extra image are rejected.

Rules:

- Use `__Host-scenaria`, `__Host-scenaria-guest`, and the `scenaria-guest`
  key label for all API sessions, with no fallback to old cookies.
- Use `scenaria_<client>` for ComfyUI uploads and outputs and keep the strict
  single-prefix, single-image output check.
- Pre-switch `scenerra_` provider files remain private and are not deleted.

### Slice 9: Rename the stored database and new recovery objects

- **Status:** in progress
- **Merge:** on green

Picked for a build by the user on 2026-12-23.

**Merge hold** Don't merge on green checks alone or enable auto-merge. Wait until
the owner approves the [Switch 2](#switch-2-the-hosted-installation) window,
`SCENERRA_DEV_DEPLOY_ENABLED` is off, `SCENARIA_DEV_DEPLOY_ENABLED` is unset,
deployments are drained and the combined held group passes its tests. Then
update this PR from master, require its checks again and merge it in its turn.
Install only the final artifact built after Slice 11 merges.

**Outcome** Every current reader and writer uses `scenaria.sqlite` with its
sidecars, including [recovery](../../apps/hosted/recovery.ts), new
`<point>/scenaria.sqlite` objects, both hosting layouts, their guides and the
receiver's check for existing state, with the file name only. Artwork paths,
`point.json` and `jobs.disabled` keep their names. Add no second lookup.

**Verify** Back up and restore a new-format point through the packaged
rehearsal. Prove the new restore refuses an old-format point without partial
output. Prove the receiver refuses `scenaria.sqlite` or any of its sidecars when
no release baseline exists.

### Slice 10: Rename the dev installation

- **Status:** in progress
- **Merge:** on green

Picked for a build by the user on 2026-12-23.

**Merge hold** Don't merge on green checks alone or enable auto-merge. Wait until
the owner approves the [Switch 2](#switch-2-the-hosted-installation) window,
`SCENERRA_DEV_DEPLOY_ENABLED` is off, `SCENARIA_DEV_DEPLOY_ENABLED` is unset,
deployments are drained and the combined held group passes its tests. Then
update this PR from master, require its checks again and merge it in its turn.
Install only the final artifact built after Slice 11 merges.

**Outcome** The [dev files](../../apps/hosted/dev/README.md) define a complete
new installation: `scenaria-dev-*` and `scenaria-tunnel` units with their
descriptions, `scenaria-dev-api` and `scenaria-dev-worker` accounts, the
`scenaria-dev-data` group, the generation drop-in, the `inet scenaria_dev`
table, `/etc/scenaria-edge`, and `scenaria-dev` trees under `/etc`, `/opt` and
`/var/lib`. The hosted dev server uses the matching state and artwork paths.
Loopback ports, sandboxing and the egress rules don't change.

This slice also owns the exact commands for
[Switch 2](#switch-2-the-hosted-installation) and its rollback, including two
one-time firewall files. `provider.nft` destroys only its own table and the
egress unit has no stop action, so stopping the old unit leaves its table
loaded. Each one-time file destroys the outgoing table and loads the rendered
incoming one in a single `nft -f` transaction, one for the move and one for
rollback. Update [EDGE.md](../../apps/hosted/dev/EDGE.md) to the new names and
keep its two routes, redirects and 404 fallback.

**Verify** Extend the unit tests to the worker, egress and tunnel files so every
account, directory and unit dependency this slice owns refers to the new
installation. Check rendered units with `systemd-analyze verify` in a disposable
environment. In a disposable network namespace, apply each one-time file and
prove that only the incoming table remains, only its worker account reaches the
provider, and a failed load leaves the outgoing table in place. Keep the
paused-mode and single listener checks.

### Slice 11: Rename the delivery path

- **Status:** in progress
- **Merge:** on green

Picked for a build by the user on 2026-12-23.

**Merge hold** Don't merge on green checks alone or enable auto-merge. Wait until
the owner approves the [Switch 2](#switch-2-the-hosted-installation) window,
`SCENERRA_DEV_DEPLOY_ENABLED` is off, `SCENARIA_DEV_DEPLOY_ENABLED` is unset,
deployments are drained and the combined held group passes its tests. Then
update this PR from master, require its checks again and merge it last.
Install only the final artifact built from that merge.

**Outcome** The receiver, installer, forced command and `deploy.sh` use the
`scenaria-dev-deploy` account and tag, `/usr/local/lib/scenaria-dev`, and Slice
10's directories and API units. [Plans](../../.github/workflows/plans.yml) uses
`SCENARIA_DEV_DEPLOY_*` settings, `scenaria-dev-<sha>-<attempt>`,
`scenaria-dev.zip`, the `scenaria-dev` concurrency group and a new step label.
The `dev` environment, `TS_OIDC_CLIENT_ID` and `TS_OIDC_AUDIENCE` stay.

Work can start before Slice 3 merges. When integrating it, keep its exact
`octadecimal/scenaria` workflow guard and receiver provenance check unchanged.

The release guide covers what the installer doesn't:

- A distinct restricted key pair for the new account. The old key isn't reused.
- The host's SSH server settings, which the installer never touches. Compare the
  effective settings for the old and new accounts with `sshd -T -C`, including
  `Match`, `AllowUsers`, `AuthorizedKeysFile` and login methods.
- The first activation by hand, described in Switch 2.

**Verify** Run the receiver and deploy script tests, ShellCheck and packaging.
Extend Slice 3's guard test to prove the deploy job is skipped while the new
switch is unset, even if the old one is on. Add an installer test that runs only
on the disposable GitHub-hosted runner. It proves a clean install, then a
refusal for each existing account, group, helper directory, sudo policy, release
tree and `current` link, with nothing changed. Prove activation still rolls back
on a failed health check.

After the last refresh, add one check over the combined tree: every runtime
variable, database file, state and artwork path, account, unit and release path
agrees between the API, worker, receiver and guides, and no component mixes old
and new roots.

### Slice 12: Close the rename

- **Status:** in progress
- **Merge:** on green
- **Depends on:** Slice 4, Slice 5, Slice 6, Slice 7, Slice 8, Slice 9, Slice 10, Slice 11

Picked for a build by the user on 2026-12-23.

**Merge hold** Don't merge on green checks alone or enable auto-merge. Wait until
Switch 2 is verified on the host and the owner approves turning on
`SCENARIA_DEV_DEPLOY_ENABLED`. `SCENERRA_DEV_DEPLOY_ENABLED` stays off.

**Outcome** After a verified Switch 2, this documentation-only PR records the
rehearsal and switch results without private details, lists the remaining old
names and completes the plan. It updates current statements that the earlier
slices don't own, such as the naming note in `AGENTS.md`, the root README, the
design brief's introduction and the planning index row. Dated decisions, studies
and measurements stay as written.

This merge proves automatic deployment through the new account, tag, secret and
paths. Once it works, get the owner's approval to revoke the old deploy access:
remove the old key, sudo rule, SSH server settings, GitHub variables and
secret. Confirm the old Tailscale tag and grant were retired at Switch 2.
Test the new deploy login and an administrator
login before and after. Keep the old accounts locked so their IDs aren't reused
for files in the retained copy. Keep the old state, release, configuration and
backups. Deleting any of them needs a separate decision.

Developer checkouts keep their paths while threads use them, because moving one
breaks its linked worktrees. After this slice, the coordinator creates a fresh
canonical `scenaria` checkout on each machine for new work. Old checkouts stay
until their work is finished and clean.

**Verify** Match the workflow's artifact, SHA and digest to the installed link.
Prove the old deploy key is refused after revocation. Repeat both repository
searches and check the installed units, accounts, paths, firewall tables, GitHub
settings, tailnet policy and tunnel for old names. The PR lists every remaining
match under one of the exceptions in [Scope](#scope), and any other match blocks
completion. Record the results that follow the merge in the PR conversation.

## Switch 1: the GitHub repository

The coordinator asks the owner before starting (Decision 4) and presents the
backup, rehearsal and rollback. The running instance keeps serving its old names
throughout.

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
   Keep a private backup of the repository's refs, settings and rules, the
   Tailscale policy, the installed receiver and a verified recovery point.
   On a disposable machine, rehearse replacing the receiver and putting the old
   one back, with archives from both slugs. Coordinate with active PR owners,
   freeze unrelated merges, turn off `SCENERRA_DEV_DEPLOY_ENABLED` and drain
   deployments.
3. **Switch trust with deployment off.** Merge the reviewed Slice 3 PR under the
   old name. Let that run finish and discard it as a deployment candidate.
   Rename the same repository. Verify its ID and protections again. Verify the
   issuer, audience and exact subject at each end. Expect
   `repo:octadecimal@<owner-id>/scenerra@<repo-id>:environment:dev` to become
   `repo:octadecimal@<owner-id>/scenaria@<repo-id>:environment:dev` with
   unchanged IDs. Stop on a mismatch. Replace the old Tailscale binding without
   wildcards. Verify effective grants allow the deploy tag only TCP 22 to this
   VPS. Replace the installed root receiver from reviewed source independently.
   The ZIP cannot do it. Don't rerun the bootstrap installer here or accept both
   repository identities. Check key restrictions, forced command and sudo policy
   again.
4. **Verify before resuming.** Update remotes per clone and check every linked
   worktree, upstream, PR and integration on both machines. Confirm T3 project
   and thread links and Upshot project and dashboard resolution still identify
   the same checkout. Check each external caller by new slug. Preserve local
   paths and uncommitted work. Test fetch and PR checks directly at the new URL.
   With deployment still off, validate a fresh master commit under the new slug
   and its artifact ID, digest, provenance and migration fingerprint. Turn on
   `SCENERRA_DEV_DEPLOY_ENABLED` last, for one subsequent new master SHA covered
   by this switch's go-ahead, such as Slice 5, 6 or 7. Turn it off again
   afterward. Never use a rerun or already-active response to prove the change.
   Check that exact run, installed link and SHA, then repeat Slice 1 checks and
   verify sign-in, isolation, project history and artwork.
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

1. **Merge the held group with deployment off.** Confirm
   `SCENERRA_DEV_DEPLOY_ENABLED` is off, `SCENARIA_DEV_DEPLOY_ENABLED` is unset
   and deployments are drained. Both stay that way until Slice 12.
   - Archive the installed old release first: its ZIP, digest, SHA, provenance
     and pinned Node runtime. Check that the archive unpacks and its restore
     command runs. Don't merge a held PR without it.
   - Combine all five PRs in order on a disposable integration branch and pass
     the full checks and packaged rehearsal.
   - Merge Slices 4, 8, 9, 10 and 11 one at a time. Update each from the new
     master, require its checks again, and recheck both switches before merging.
2. **Fix the final artifact.** Freeze merges after Slice 11. Require that master
   commit's `check` and recovery jobs, then record its artifact ID, digest, SHA
   and provenance and keep a private copy of the archive. Require the migration
   fingerprint to equal the installed one. Never use an artifact from a partly
   merged group. Any later code change means a new artifact and another
   rehearsal.
3. **Rehearse once.** Use that exact artifact and the archived old release on a
   disposable Ubuntu x64 machine with synthetic data. Start from the old
   installation with active generation and jobs in every state. Run steps 4 to 8,
   reboot, roll back, reboot again, and run forward again. After each reboot,
   only the intended units and firewall table are present. Use a synthetic
   provider, interface and tunnel. Prove no job runs twice or without approval.
   Restore one old-format recovery point through the archived reader, the
   translation and the final build. Correct the runbook and repeat any step that
   differed.
4. **Prepare beside the old installation.** Before anything stops, check access
   and capacity. A missing item cancels the window.
   - Recheck the installed state, shared-host services, ports, boot settings,
     log filters, alerts, backup schedules and R2 configuration. If the bucket's
     own name contains the old name, prepare a new private bucket for new points
     and keep the old one for reading.
   - From an administrator's machine, confirm Cloudflare access to view the
     redirects and to rename the tunnel in both directions. The tunnel's own
     credential on the host can't do this. Keep the account certificate off the
     host. Confirm Tailscale policy, GitHub and any needed R2 access too.
   - Find every launcher on both machines that sets an old variable. Confirm
     space for a second copy of state plus the backup.

   Then build the new installation without starting it.
   - Create the new accounts, group, trees, pinned Node, configuration and
     units. Leave the units disabled. Generate a new session key, so copied
     cookies stop working, and keep the old one with the backup.
   - Run the reviewed bootstrap installer once with a new key pair. Add any SSH
     server settings the new account needs: save the current files, keep an
     administrator session open, validate with `sshd -t`, reload, and test the
     new forced command and an existing administrator login. Restore the saved
     files if either fails.
   - Create the new GitHub variables and store the new private key as the new
     secret. Never try to read the old secret back.
   - Place the final artifact by hand, because the receiver refuses existing
     state without a baseline. Under the new root's receiver lock, use the new
     receiver's `unpack` with the recorded provenance. Publish the root-owned
     directory as `releases/<order>-<sha>-<artifact>-<digest>`, with that
     relative path in `.installed`, and point the relative `current` link at it.
     Check `REVISION`, `PROVENANCE.json`, `MIGRATIONS.sha256` and that the
     receiver's own `current` function accepts the link. Make the worker's
     separate root-owned copy outside `releases`.
5. **Stop and back up.** If R2 backups are configured, take a verified online
   point with the old release first. In the app, pause or cancel queued and
   waiting jobs. Stop the old tunnel to close ingress. Let the worker settle its
   current job, then stop the worker, API and socket. Confirm no writer remains
   and record any job not yet finished, paused or cancelled. One still marked
   running is uncertain, because its request may have reached the provider. Take
   a private cold copy of the whole state with sidecars, artwork, ownership and
   modes, plus configuration, units, SSH settings and both release targets.
   Restore it into an empty private directory and verify it with the old
   release. Don't continue without a verified copy. Then add `jobs.disabled` to
   the old state.
6. **Move.** Run Slice 7's command from the stopped state into a new empty
   directory, then apply the new ownership and modes. Compare project, job and
   artwork inventories. Stop and disable all old units, including egress, and
   move their files into the retained copy so nothing can start them as a
   dependency. Reload systemd. Apply Slice 10's one-time firewall file, then
   enable and start the new egress unit. Confirm that only `inet scenaria_dev`
   remains and other tables are unchanged. A leftover old table would block the
   new worker.
7. **Validate before any job runs.** Keep `jobs.disabled` in place and ingress
   closed. Start only the API and socket. Migration fingerprints match, so the
   usual worker-first order for schema changes doesn't apply. Check loopback
   health against the exact SHA, integrity, file access for each account,
   sign-in, project history, artwork, save and reopen. Confirm the API and
   worker use the same database and artwork root. Check that only the new worker
   account can reach the provider.

   Confirm no job is queued, waiting or running. Paused and interrupted work
   stays that way until the owner resumes or retries it. If the instance was
   paused before, leave the worker off. Otherwise remove the marker, start the
   worker, run one approved synthetic concept and confirm its new file prefix.
8. **Open.** Confirm the old addresses redirect at Cloudflare. Keep the tunnel's
   `www.scenaria.app` and retained `scenerra.com` routes to 3190 and the 404
   fallback. Removing the retained route needs separate authorization. Start the
   new tunnel unit and complete the edge guide's recovery checks. Also check
   that an old cookie is signed out, SSE is immediate, and the owner can sign
   in.

   From the administrator's machine, rename the tunnel
   [in place by ID](https://developers.cloudflare.com/tunnel/reference/useful-commands/),
   keeping its UUID and credential. Never delete it. No configuration uses the
   name, so a failed rename doesn't end the window, but fix it before Slice 12.
   Replace the old deploy tag and its grant with the new tag, limited to TCP 22
   on this VPS. Enable the new units at boot. Point backups at the new state and
   verify one new point. Check the shared host's other services.
9. **Retain.** Keep the old tree, state, configuration, units, locked accounts
   and verified copy, all private and unused. Update the launchers on both
   machines and carry over the local trial directories as Slice 5 describes.
   Report the result and tell the owner when Slice 12 can merge.

**Rollback.** At any failure from step 5 on:

1. Stop and disable the new tunnel, worker, API, socket and egress units and
   move their files aside. Preserve the new state separately if it accepted
   writes.
2. Put the old unit files back and reload systemd. Apply the reverse one-time
   firewall file, enable and start the old egress unit, and confirm that only
   `inet scenerra_dev` remains.
3. Restore the old configuration and release targets, then start the old API and
   socket with `jobs.disabled` still in the old state.
4. Compare its jobs with the new state. Work still pending there may already
   have run in the new installation. In the app, pause or cancel every queued or
   waiting job. With the owner's approval, cancel any stuck running job in
   the old app without retrying it. Reconcile newer writes before reopening. Leave the
   worker disabled until the owner has reviewed uncertain work. Never restart a
   worker that was paused before the switch without approval.
5. Restore the old tunnel configuration and start its unit last. Restore the old
   tunnel name and backup schedule if they changed. Re-enable the old units at
   boot. Check the old SHA, sign-in, projects, artwork and egress.

Apart from the marker, the move only reads the old state, so it needs no restore
unless its checks fail. Use the verified copy then. Restore saved SSH settings
if the new ones caused the failure.

Keep both switches off after a rollback, because master no longer matches the
host. The deploy tag isn't needed while they are off. Either repair forward and
ask for a new window, or revert the held PRs together through one reviewed PR
and restore the old tag before enabling anything. Don't reverse Switch 1.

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
