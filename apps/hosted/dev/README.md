# Single hosted development instance

This is the hosted Scenaria development instance. The `scenerra-dev` names
identify the installation on the shared host.
For the default paused mode use just the [socket](scenerra-dev-api.socket) and
[service](scenerra-dev-api.service) in this directory. Leave the separate
D55 worker, provider credentials, firewall policy and other services alone.

Keep both units, the Node executable under `/opt/scenerra-dev/node/bin`,
the releases and the `/opt/scenerra-dev/current` link under root control.
The release contains `REVISION` (full lowercase Git SHA), `dist/harness`,
`dist/node`, the package manifest and runtime dependencies. Use a dedicated
non-login `scenerra-dev-api` user and group with no supplementary access.
Only that account needs write access to `/var/lib/scenerra-dev` (0700),
including `scenerra.sqlite`, its sidecars and `art/`. Follow the
[account provisioning guide](../../api/README.md) as that user with the
same database and a private umask.

The root-only `/etc/scenerra-dev/api.env` contains only
`SCENARIA_ORIGIN=https://www.scenaria.app` and a persistent
`SCENARIA_SESSION_KEY` of 32 random bytes encoded as hex. The edge redirects
the bare apex and earlier hostnames to the canonical origin before sending
traffic to the application. Dedicate the canonical hostname to Scenaria since
cookies span ports. See the [Cloudflare edge runbook](EDGE.md) for the dedicated
connector, redirects and checks.
Use the dedicated Cloudflare Tunnel as the only public route to
`http://127.0.0.1:3190`. Never forward other front ends to that listener.
The hosted sign-in limit of 30 attempts per minute uses a single valid
[`CF-Connecting-IP`](https://developers.cloudflare.com/fundamentals/reference/http-headers/#trust-visitor-ip-headers)
from the IPv4 loopback peer. Local processes can also reach this socket.
An absent or invalid value falls back to the direct peer budget.
`X-Forwarded-For` is ignored. The separate six-attempt limit per normalized
username, session checks and CSRF checks remain active.

Honor the origin's cache headers. Only fingerprinted JS and CSS are public
and immutable. Keep event-stream buffering off and verify the initial SSE
comment arrives immediately through the edge.

Manage the service unit. It requires the matching socket and stopping it
stops the socket too. Systemd binds the single host listener and passes it
directly to Node as file descriptor 3. The process can accept requests and
stream replies while its own network namespace has only private loopback.
New sockets are limited to IPv4 and outbound connect calls are denied.
No proxy process, second port or host-wide rule is needed.

The service reads the editor bundle and SHA from its working directory on
startup. Check `GET /healthz` for the expected `{"sha":"…"}` after a restart.
The editor can open and save existing scenes. The API rejects job submission,
build, control and refinement requests with HTTP 503 before any queue write.
There is no worker or provider in this configuration.

## Opt in one private development account

Use only for personal development and evaluation. Check the
[FLUX.1 dev terms](https://huggingface.co/black-forest-labs/FLUX.1-dev/blob/main/LICENSE.md)
including filtering or review obligations before use. Keep prompts and outputs
private and review content before sharing. Reassess permissions before
production or access by others. The worker uses the existing concept, build
and refinement workflows. It has no local trial opt-ins.

1. Verify the existing private route and Desktop identity independently.
   Do not grant new tailnet access or expose ComfyUI through ingress.
   The shared VPS also answers SSH from Desktop, so the dedicated-host
   blanket drops in the parent guide are unsuitable here. Create a stable
   non-login `scenerra-dev-worker` user and separate `scenerra-dev-data` group.
   Check that no other workload depends on this provider port.
2. In [provider.nft](provider.nft), replace both address tokens with the
   verified numeric Desktop Tailscale IPv4 and IPv6 addresses. Install as
   root at `/etc/scenerra-dev/provider.nft`. Require nft with atomic
   `destroy table` support. Validate with `nft -c -f`, install and enable
   [the egress unit](scenerra-dev-egress.service) now and at boot. Check
   `nft list table inet scenerra_dev`. Only the worker UID can connect
   from the host to this IPv4 port via tailscale0. Other worker destinations,
   forwarded connections to this port and its IPv6 alternative are dropped.
   Keep this table intact through firewall reloads. Stop the worker before
   changing identities, routes or rules. Repeat these checks after changes.
3. Under root-only `/etc/scenerra-dev`, write `provider.env` containing
   only `SCENARIA_COMFY_ORIGIN=http://<Desktop IPv4>:8188`. Verify the
   worker UID can probe the required installed workflows, and both the API
   UID and an unrelated UID fail to reach the same listening provider.
   Offline operation after setup is supported. The API retains its network sandbox.
4. Follow [maintenance and rollback](../release/README.md#changing-the-database-contract)
   with ingress closed and **both** writers stopped. Back up and rehearse
   first. Apply the [shared storage modes](../README.md#prepare-shared-storage-before-either-unit-starts)
   to `/var/lib/scenerra-dev` with group `scenerra-dev-data`. Include sidecars.
   Inspect pending work before starting the worker. The username gate applies
   to new mutations and does not cancel previously authorized jobs.
5. Substitute the same numeric IPv4 address for `@DESKTOP4@` in
   [the worker unit](scenerra-dev-worker.service) before installing. Pin
   `/opt/scenerra-dev/worker` to a separate root-owned copy of the verified
   release outside the receiver's pruning directory. Verify its REVISION,
   worker entry point and migration fingerprint. Start and enable this single
   worker before enabling submissions. Never run a second copy against this DB.
   For each upgrade compare both fingerprints before switching either copy.
   A difference requires full maintenance with **both** writers stopped.
   Switch the API link while stopped, so the worker's preflight sees the
   matching contract. Start the worker first and verify the migrated state
   before starting the API. For a compatible worker update, drain with
   SIGTERM, wait for the unit to stop, switch its copy and verify startup.
   Normal API activation does not restart or repoint the worker.
6. Install [generation.conf](generation.conf) under
   `/etc/systemd/system/scenerra-dev-api.service.d/`. Set only
   `SCENARIA_DEV_GENERATION_USER=<provisioned username>` in root-only
   `/etc/scenerra-dev/generation.env`. Run `systemctl daemon-reload`
   after changing units. Restart the API and verify SHA, session, data and
   artwork before opening ingress. Verify anonymous rejection and an
   authenticated synthetic concept through storage and reopen. If using a
   temporary test account, enable only that name for the check, log out,
   then select the owner and restart the API. Never share credentials.
   Before changing the name or pausing, let the owner finish or cancel
   work. Close ingress and stop the worker gracefully. Check again for
   pending jobs. Preserve them with the worker disabled until the same
   owner can manage them. An empty generation file and API restart pause
   all generation mutations, including job controls, while retaining
   shared storage permissions. Never leave the worker enabled in this mode.
