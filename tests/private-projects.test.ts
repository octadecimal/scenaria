import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { openDatabase } from '../libs/persistence/src/index.ts';
import { SceneIdentity } from '../libs/contracts/index.ts';
import { createProject, listProjects, projectMigrations } from '../libs/projects/index.ts';
import 'tsx/esm';

// Only the Nest adapter needs decorator compilation during source tests.
const { createApi } = await import('../apps/api/http.ts');
const origin = 'https://studio.example';
const password = 'synthetic only fixture';
const command = { name: 'Moon Garden', requestId: 'first' };

function temporaryDatabase(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'scenerra-accounts-'));
  const path = join(dir, 'projects.sqlite');
  const db = openDatabase(path);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { db, path };
}

function provision(path: string, name: string, input = password) {
  return spawnSync(process.execPath, ['apps/api/provision.ts', path, name], {
    input: input + '\n', encoding: 'utf8',
  });
}

test('CLI provisions independent accounts without replacing an existing password', t => {
  const { db, path } = temporaryDatabase(t);
  assert.notEqual(provision(path, 'Ada', 'test').status, 0);
  for (const name of ['Ada', 'Bo']) assert.equal(provision(path, name).status, 0);
  const duplicate = provision(path, 'ada', 'different synthetic password');
  assert.notEqual(duplicate.status, 0);
  assert.doesNotMatch(duplicate.stdout + duplicate.stderr, /password|synthetic/);
  const rows = db.read(tx => tx.all('SELECT password_hash FROM accounts'));
  assert.equal(rows.length, 2);
  assert.match(String(rows[0]?.password_hash), /^\$argon2id\$/);
  assert.notEqual(rows[0]?.password_hash, rows[1]?.password_hash);
});

test('creation joins the caller transaction and persists a replay after reopening', t => {
  const { db, path } = temporaryDatabase(t);
  const result = provision(path, 'Ada');
  assert.equal(result.status, 0);
  const owner = result.stdout.trim().split(' ').at(-1)!;
  db.migrate(projectMigrations);
  assert.throws(() => db.write(tx => {
    createProject(tx, owner, command);
    throw new Error('later write failed');
  }), /later write failed/);
  assert.deepEqual(db.read(tx => listProjects(tx, owner)), []);
  const first = db.write(tx => createProject(tx, owner, command));
  assert.equal(first.created, true);
  const other = openDatabase(path);
  try {
    other.migrate(projectMigrations);
    assert.deepEqual(other.write(tx => createProject(tx, owner, command)),
      { created: false, project: first.project });
  } finally {
    other.close();
  }
});

async function fixture(t: TestContext) {
  const { db, path } = temporaryDatabase(t);
  const app = await createApi({ db, origin, key: randomBytes(32) });
  t.after(() => app.close());
  const guest = await app.inject('/session');
  assert.equal(guest.statusCode, 200);
  assert.equal(guest.json().account, null);
  assert.equal(provision(path, 'Ada').status, 0);
  assert.equal(provision(path, 'Bo').status, 0);

  function credentials(response: typeof guest) {
    const cookie = response.headers['set-cookie'];
    assert.equal(typeof cookie, 'string');
    return { origin, cookie: String(cookie).split(';')[0]!, 'x-csrf-token': String(response.json().csrfToken) };
  }
  const anonymous = credentials(guest);
  async function login(username: string) {
    const response = await app.inject({
      method: 'POST', url: '/session', headers: anonymous, payload: { username, password },
    });
    assert.equal(response.statusCode, 200);
    assert.doesNotMatch(response.body, /password|argon2/);
    const headers = credentials(response);
    assert.notEqual(headers.cookie, anonymous.cookie);
    assert.notEqual(headers['x-csrf-token'], anonymous['x-csrf-token']);
    return { headers, response };
  }
  return { db, app, login, anonymous };
}

test('creates exactly one scene per request per owner and hides guessed projects', async t => {
  const { app, login } = await fixture(t);
  const ada = (await login('ada')).headers;
  const bo = (await login('bo')).headers;
  const create = (headers: typeof ada, payload = command) =>
    app.inject({ method: 'POST', url: '/projects', headers, payload });
  const first = await create(ada);
  assert.equal(first.statusCode, 201);
  const { projectId, sceneId } = SceneIdentity.parse({
    projectId: first.json().projectId, sceneId: first.json().sceneId,
  });
  assert.notEqual(projectId, sceneId);
  assert.deepEqual((await create(ada)).json(), first.json());
  assert.equal((await create(ada, { ...command, name: 'Changed' })).statusCode, 409);
  const second = await create(ada, { name: 'Forest', requestId: 'two' });
  assert.notEqual(second.json().sceneId, sceneId);
  const list = (headers: typeof ada) => app.inject({ url: '/projects', headers });
  assert.deepEqual((await list(ada)).json(), [second.json(), first.json()]);
  assert.deepEqual((await list(bo)).json(), []);
  const url = '/projects/' + projectId;
  assert.deepEqual((await app.inject({ url, headers: ada })).json(), first.json());
  const hidden = await app.inject({ url, headers: bo });
  assert.equal(hidden.statusCode, 404);
  assert.equal(hidden.body, (await app.inject({ url: '/projects/absent', headers: bo })).body);
  assert.notEqual((await create(bo)).json().projectId, projectId);
  const forged = await app.inject({
    method: 'POST', url: '/projects', headers: bo, payload: { ...command, ownerId: 'ada' },
  });
  assert.equal(forged.statusCode, 400);
  assert.equal((await app.inject('/projects')).statusCode, 401);
  assert.equal((await app.inject('/files/example')).statusCode, 404);
  assert.equal((await app.inject({ method: 'POST', url: '/register', headers: bo })).statusCode, 404);
});

test('rejects forged writes, invalidates logout immediately and enforces server expiry', async t => {
  const { db, app, login, anonymous } = await fixture(t);
  const forged = { ...anonymous, origin: 'https://foreign.example' };
  assert.equal((await app.inject({
    method: 'POST', url: '/session', headers: forged, payload: { username: 'ada', password },
  })).statusCode, 403);
  const { response, headers } = await login('ada');
  assert.deepEqual((await app.inject({ url: '/session', headers })).json(), response.json());
  assert.equal((await app.inject({
    url: '/projects', headers: { cookie: headers.cookie.replace('=', '=x') },
  })).statusCode, 401);
  for (const flag of [/HttpOnly/, /Secure/, /SameSite=Strict/, /Max-Age=\d+/]) {
    assert.match(String(response.headers['set-cookie']), flag);
  }
  const read = () => app.inject({ url: '/projects', headers });
  assert.equal((await read()).headers['cache-control'], 'no-store');
  for (const patch of [{ origin: '' }, { origin: forged.origin }, { 'x-csrf-token': anonymous['x-csrf-token'] }]) {
    const result = await app.inject({
      method: 'POST', url: '/projects', headers: { ...headers, ...patch }, payload: command,
    });
    assert.equal(result.statusCode, 403);
  }
  assert.equal((await app.inject({ method: 'DELETE', url: '/session', headers: { ...headers, 'x-csrf-token': '' } })).statusCode, 403);
  assert.deepEqual((await read()).json(), []);
  assert.equal((await app.inject({ method: 'DELETE', url: '/session', headers })).statusCode, 204);
  assert.equal((await read()).statusCode, 401);
  const next = await login('ada');
  db.write(tx => tx.run('UPDATE sessions SET expires_at = 0'));
  assert.equal((await app.inject({ url: '/projects', headers: next.headers })).statusCode, 401);
});

test('invalid sign-ins do not disclose membership and attempts are bounded', async t => {
  const { app, anonymous } = await fixture(t);
  const attempt = (username: string) => app.inject({
    method: 'POST', url: '/session', headers: anonymous, payload: { username, password: 'wrong' },
  });
  const denied = await attempt('ada');
  assert.equal(denied.statusCode, 401);
  assert.equal((await attempt('absent')).body, denied.body);
  for (let i = 0; i < 5; i++) await attempt('ada');
  assert.equal((await attempt('ada')).statusCode, 429);
});
