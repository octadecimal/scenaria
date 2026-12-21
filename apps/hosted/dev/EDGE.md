# Scenerra HTTPS edge

There is one Scenerra instance on the shared OVHcloud VPS. The canonical
browser origin is `https://scenerra.com`. Cloudflare redirects the exact apex
`scenerra.app` to the canonical origin with HTTP 307, preserving the path,
query string and method. The alternate hostname needs only a proxied DNS
record for the redirect. It has no origin route.

The locally managed Cloudflare Tunnel named `scenerra` runs as its own
[systemd service](scenerra-tunnel.service). Place the tunnel's scoped
credentials at `/etc/scenerra-edge/tunnel.json` as root with mode 0600.
Keep the account management certificate off the VPS. Set
`/etc/scenerra-edge/config.yml` as shown below. Substitute the UUID from the
Scenerra tunnel.

```yaml
tunnel: <Scenerra tunnel UUID>
credentials-file: /run/credentials/scenerra-tunnel.service/tunnel.json
ingress:
  - hostname: scenerra.com
    service: http://127.0.0.1:3190
  - service: http_status:404
```

Before adding DNS, verify the connector at
`http://127.0.0.1:3191/ready` and compare the app's loopback `/healthz` to
the activated SHA. Confirm the canonical apex has no conflicting address
record before routing it to the tunnel. On both public hostnames, verify
normal TLS validation, the redirect, and the editor and guest session at
the canonical origin. Sign in with a provisioned account and verify the
initial event-stream comment arrives without waiting for an event.

The public browser session uses Scenerra's own sign-in. Provision only
intended accounts using the server CLI. Forward API and SSE responses
without caching or buffering. Scenerra uses the Cloudflare visitor IP for
rate limiting through its loopback tunnel and ignores generic forwarded
addresses. Use the Scenerra-specific connector for this app.

If ingress fails, stop just `scenerra-tunnel.service` to take Scenerra
offline while leaving the shared connector in service. Restore ingress
only after the expected release and sign-in pass at loopback. For an
app rollback, see the [release runbook](../release/README.md).
