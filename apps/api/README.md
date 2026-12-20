# Private project API

Build with `npm run build`. Provision accounts on the server by piping one
password line from a secret source into
`node dist/node/apps/api/provision.js DATABASE USERNAME`. Use a local SQLite
file under a private directory. The command accepts 15–1024 characters from
standard input, refuses interactive echo and never replaces an account.
Usernames use 1–64 ASCII letters, digits, dots, hyphens or underscores and
are stored in lowercase. There is no registration endpoint.

Run `node dist/node/apps/api/server.js` behind a same-origin HTTPS proxy. Set
`SCENERRA_DATABASE` to the same file, `SCENERRA_ORIGIN` to the exact HTTPS
origin without a trailing slash, and `SCENERRA_SESSION_KEY` to a persistent
secret containing 32 random bytes encoded as hex. Listen on loopback using
`PORT` (default 3000). Stop with Ctrl+C. The sign-in limits count attempts
per minute per normalized name (6) and per direct peer (30). A reverse proxy
shares that peer budget. Forwarded addresses are ignored.

## Client sequence

1. GET `/session` for `{ account, csrfToken }`. The account is null until
   sign-in. Keep both HTTP-only cookies in the same cookie jar and send
   `X-CSRF-Token` and the exact Origin on each mutation. Anonymous and
   signed-in sessions use separate cookies so a delayed anonymous response
   cannot overwrite a newer sign-in.
2. POST `/session` with JSON `{ username, password }`. Use the returned
   account and **new** token. Sessions expire after eight hours.
3. POST `/projects` with JSON `{ requestId, name }`. A retry returns the
   original `{ projectId, sceneId, name }`. A different name for the same
   request ID returns 409. GET `/projects` lists your projects newest first.
   GET `/projects/:projectId` returns one or 404.
4. DELETE `/session` to sign out. Discard account state on logout or 401.
   Start again with GET `/session`.

## Integration

Register `projectMigrations` from `libs/projects` with the complete migration
list when wiring additional repositories into these entry points. Migration
600 creates the account, session, project and scene identity tables. For
protected commands, use `requireAccount` and `ownedProject` in the same
snapshot or write transaction as the protected data. Never accept an owner
from the client. Call `createProject` in the initial job transaction and
enqueue only when it returns `created: true`. No built scene exists yet.

Run `node --test tests/private-projects.test.ts` for disposable database,
CLI and HTTP checks. The test loads the decorator compiler for Nest only.
