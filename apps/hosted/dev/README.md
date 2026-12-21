# Single hosted instance with generation paused

The `scenerra-dev` names identify the installation on the shared host.
Use just the [socket](scenerra-dev-api.socket) and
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
`SCENERRA_ORIGIN=https://scenerra.com` and a persistent
`SCENERRA_SESSION_KEY` of 32 random bytes encoded as hex. The edge redirects
the alternate hostname to the canonical origin before sending traffic to
the application. Dedicate that hostname to Scenerra since cookies span ports.
See the [Cloudflare edge runbook](EDGE.md) for the dedicated connector and
DNS cutover checks.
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
