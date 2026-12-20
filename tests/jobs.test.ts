import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { hash } from '@node-rs/argon2';
import sharp from 'sharp';
import { runTurn, type Handler } from '../apps/worker/runner.ts';
import { artworkStore } from '../libs/artwork/index.ts';
import { ProjectEvent, JobSnapshot, JobPayload, ConfirmPlan, SelectCandidate } from '../libs/contracts/index.ts';
import { appendChat, publishResult } from '../libs/jobs/index.ts';
import { approval, fakeOperations } from '../libs/testing/index.ts';
import { retryWarning } from '../libs/queue/index.ts';
import { openDatabase } from '../libs/persistence/src/index.ts';
import { insertAccount } from '../libs/projects/index.ts';
import 'tsx/esm';

const { createApi } = await import('../apps/api/http.ts');
const origin = 'https://studio.example';
const prompt = '  A garden\n at sunset.  ';
const payload = { kind: 'concept', prompt, dimensions: { width: 64, height: 64 }, references: [] };
const command = { requestId: 'first', payload };

async function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'scenerra-jobs-'));
  const path = join(dir, 'test.sqlite');
  const key = randomBytes(32);
  const worker = openDatabase(path);
  let db = openDatabase(path);
  const start = async () => {
    const app = await createApi({ db, key, origin, artworkRoot: dir });
    await app.listen(0, '127.0.0.1');
    return app;
  };
  let app = await start();
  const restart = async () => {
    await app.close();
    db.close();
    db = openDatabase(path);
    app = await start();
  };
  t.after(async () => {
    await app.close();
    db.close();
    worker.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const passwordHash = await hash('test');
  async function signIn(username: string) {
    worker.write(tx => insertAccount(tx, username, passwordHash));
    const guest = await app.inject('/session');
    function headers(response: typeof guest) {
      return { origin, cookie: String(response.headers['set-cookie']).split(';')[0]!,
        'x-csrf-token': String(response.json().csrfToken) };
    }
    const response = await app.inject({ method: 'POST', url: '/session', headers: headers(guest),
      payload: { username, password: 'test' } });
    assert.equal(response.statusCode, 200);
    return headers(response);
  }
  const owner = await signIn('ada');
  const other = await signIn('bo');
  const project = await app.inject({ method: 'POST', url: '/projects', headers: owner,
    payload: { name: 'Synthetic', requestId: 'new' } });
  const projectId = String(project.json().projectId);
  const base = '/projects/' + projectId;
  const request = (route: string, body?: object, headers = owner) =>
    app.inject({ url: base + route, headers, ...(body ? { method: 'POST' as const, payload: body } : {}) });
  return { request, restart, other, owner, worker, projectId, store: artworkStore(worker, dir),
    url: async () => await app.getUrl() + base };
}

test('submit once, retain verbatim Chat, pause and resume after an API restart', async t => {
  const { request, restart } = await fixture(t);
  const first = await request('/jobs', command);
  assert.equal(first.statusCode, 201);
  assert.deepEqual((await request('/jobs', command)).json(), first.json());
  assert.equal((await request('/jobs', { ...command, payload: { ...payload, prompt: 'Changed' } })).statusCode, 409);
  const job = '/jobs/' + first.json().id;
  const control = job + '/control';
  assert.equal((await request(control, { kind: 'pause' })).json().state, 'paused');
  await restart();
  const state = (await request('/jobs')).json();
  assert.equal(state.jobs.length, 1);
  assert.equal(state.jobs[0].state, 'paused');
  assert.equal(state.chat.entries[0].message.prompt, prompt);
  assert.equal(state.chat.entries.length, 2);
  assert.equal((await request(control, { kind: 'resume' })).json().state, 'queued');
  assert.equal((await request(control, { kind: 'cancel' })).json().state, 'cancelled');
  assert.equal((await request(control, { kind: 'resume' })).statusCode, 409);
  assert.equal((await request(job)).json().state, 'cancelled');
});

const handler: Handler = {
  input: () => ({
    workflow: { id: 'garden', version: 'v1' }, operation: { ...payload, kind: 'concept' },
  }),
  canPublish: () => true,
  async prepare() { return { kind: 'advance', progress: 1, checkpoint: { private: 'internal-only' } }; },
  publish(tx, job) {
    appendChat(tx, job.projectId, job.id, { kind: 'director', text: 'Reviewed' });
    appendChat(tx, job.projectId, job.id,
      { kind: 'issue', issueId: 'flag', elementId: 'left', text: 'Check the edge' });
    appendChat(tx, job.projectId, job.id, { kind: 'summary', text: 'Done' });
    publishResult(tx, job.projectId, job.id, { kind: 'concept', conceptId: 'art', thumbnailId: 'thumb' });
  },
};

type Fixture = Awaited<ReturnType<typeof fixture>>;
async function artwork({ store, projectId }: Fixture) {
  const size = { width: 2, height: 2 };
  const bytes = await sharp({ create: { ...size, channels: 4, background: 'red' } }).png().toBuffer();
  await store.publish(projectId, {
    variant: { id: 'art', assetId: 'garden', sourceId: 'art', pivot: { x: 0, y: 0 },
      crop: { source: size, region: { ...size, x: 0, y: 0 }, output: size } },
    prompt, provider: 'fake', model: 'fake', workflow: { id: 'garden', version: 'v1' },
    references: [], settings: {}, derivatives: ['thumb'],
  }, [{ id: 'art', bytes }, { id: 'thumb', bytes }]);
  return bytes;
}

async function stream(f: Fixture, after: number, last?: number) {
  const response = await fetch(await f.url() + '/events?after=' + after, {
    headers: { ...f.owner, ...(last === undefined ? {} : { 'Last-Event-ID': String(last) }) },
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type')!, /text\/event-stream/);
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let data = '';
  async function next() {
    for (;;) {
      const end = data.indexOf('\n\n');
      if (end >= 0) {
        const frame = data.slice(0, end);
        data = data.slice(end + 2);
        if (frame.startsWith(':')) continue;
        const item = ProjectEvent.parse(JSON.parse(frame.split('data: ')[1]!));
        assert.equal(frame.split('\n')[0], 'id: ' + item.sequence);
        return item;
      }
      const chunk = await reader.read();
      if (chunk.done) return null;
      data += chunk.value;
    }
  }
  return { next, close: () => reader.cancel() };
}

test('worker crosses snapshot and API restart, replay joins live results without a second submission', async t => {
  const f = await fixture(t);
  const { request, worker } = f;
  await artwork(f);
  await request('/jobs', command);
  const snapshot = () => request('/jobs').then(r => JobSnapshot.parse(r.json()));
  const initial = await snapshot();
  const old = await stream(f, initial.cursor);
  await old.close();
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const turn = runTurn(worker, { ...fakeOperations, async run(input, signal) {
    started.resolve();
    await finish.promise;
    return fakeOperations.run(input, signal);
  } }, handler);
  await started.promise;
  await f.restart();
  assert.equal((await snapshot()).jobs[0]?.state, 'running');
  const live = await stream(f, 0, initial.cursor);
  const running = await live.next();
  assert.equal(running?.sequence, initial.cursor + 1);
  assert.equal(running?.event.type, 'job');
  finish.resolve();
  await turn;
  const completed = await snapshot();
  assert.equal(completed.jobs.length, 1);
  assert.equal(completed.jobs[0]?.state, 'completed');
  assert.equal(completed.jobs[0]?.result?.kind, 'concept');
  assert.doesNotMatch((await request('/jobs')).body, /claim|internal-only|checkpoint/);
  const types = [];
  for (let i = running.sequence + 1; i <= completed.cursor; i++) {
    const item = await live.next();
    assert.equal(item?.sequence, i);
    types.push(item.event.type);
  }
  assert.deepEqual(types, ['chat', 'chat', 'chat', 'result', 'job']);
  await live.close();
  await f.restart();
  assert.deepEqual(await snapshot(), completed);
  const replayed = await stream(f, completed.cursor - 1);
  assert.equal((await replayed.next())?.sequence, completed.cursor);
  await replayed.close();
  const latest = (await request('/chat?limit=2')).json();
  const older = (await request('/chat?limit=2&before=' + latest.before)).json();
  assert.deepEqual([...older.entries, ...latest.entries], completed.chat.entries);
  assert.equal(older.before, null);
  const route = '/jobs/' + completed.jobs[0]!.id + '/control';
  const retry = { kind: 'retryElement', requestId: 'new', elementId: 'left', issueId: 'flag' };
  assert.equal((await request(route, { ...retry, elementId: 'right' })).statusCode, 404);
  const next = await request(route, retry);
  assert.equal(next.statusCode, 200);
  assert.deepEqual((await request(route, retry)).json(), next.json());
  assert.equal((await request(route, { ...retry, requestId: 'twice' })).statusCode, 409);
  assert.equal((await snapshot()).jobs.length, 2);
});

test('interrupted attempts require a matching acknowledgement, dismissal survives restart', async t => {
  const { request, restart, worker } = await fixture(t);
  const id = (await request('/jobs', command)).json().id;
  const route = '/jobs/' + id;
  const control = (action: object) => request(route + '/control', action);
  const interrupt = () => runTurn(worker, { ...fakeOperations, async run() { throw new Error('lost'); } }, handler);
  await interrupt();
  await restart();
  assert.equal((await request(route)).json().warning, retryWarning);
  const retry = { kind: 'retry', attempt: 1, acknowledged: true };
  assert.equal((await control({ ...retry, acknowledged: false })).statusCode, 400);
  assert.equal((await control(retry)).json().attempt, 2);
  assert.equal((await control(retry)).statusCode, 409);
  await interrupt();
  assert.equal((await control({ kind: 'dismiss', attempt: 1 })).statusCode, 409);
  assert.equal((await control({ kind: 'dismiss', attempt: 2 })).json().state, 'cancelled');
  await restart();
  assert.equal((await request(route)).json().state, 'cancelled');
});

test('deny foreign reads and commands, scope file references and end streams on lost access', async t => {
  const f = await fixture(t);
  const { request, other, worker } = f;
  const bytes = await artwork(f);
  const first = await request('/jobs', command);
  const job = '/jobs/' + first.json().id;
  for (const route of ['/jobs', job, '/chat', '/events', '/files/art', '/files/thumb']) {
    assert.equal((await request(route, undefined, other)).statusCode, 404, route);
  }
  assert.equal((await request('/jobs', command, other)).statusCode, 404);
  for (const route of ['/chat?limit=0', '/events?after=invalid']) {
    assert.equal((await request(route, undefined, other)).statusCode, 404);
    assert.equal((await request(route)).statusCode, 400);
  }
  assert.equal((await request(job + '/control', { kind: 'cancel' }, other)).statusCode, 404);
  for (const file of ['art', 'thumb']) {
    const read = await request('/files/' + file);
    assert.equal(read.headers['content-type'], 'image/png');
    assert.deepEqual(read.rawPayload, bytes);
  }
  assert.equal((await request('/jobs', { requestId: 'second', payload: { ...payload, references: ['missing'] } })).statusCode, 404);
  assert.equal((await request('/jobs', { requestId: 'second', payload: { ...payload, claim: 'forged' } })).statusCode, 400);
  assert.equal((await request('/jobs', { requestId: 'second', payload: { kind: 'build', approval, references: [] } })).statusCode, 400);
  const live = await stream(f, (await request('/jobs')).json().cursor);
  worker.write(tx => tx.run('UPDATE sessions SET expires_at = 0'));
  assert.equal(await live.next(), null);
  assert.equal((await request('/events')).statusCode, 401);
});

test('frozen approval, refinement, build progress and candidate selection examples', () => {
  const target = { revisionId: 'r1', elementId: 'left', variantId: 'left-1' };
  ConfirmPlan.parse({ requestId: 'approve', conceptId: 'painting', planRevision: 1, source: approval.source });
  JobPayload.parse({ kind: 'build', approval, references: [] });
  JobPayload.parse({ kind: 'refine', ...target, change: { kind: 'prompt', prompt } });
  SelectCandidate.parse({ requestId: 'select', ...target, candidateId: 'candidate' });
  ProjectEvent.parse({ projectId: 'demo', sequence: 1,
    event: { type: 'job', jobId: 'build', state: 'running', progress: 0.25 } });
});

test('an unpublishable file rolls back the result, Chat and journal as a unit', async t => {
  const { request, worker } = await fixture(t);
  await request('/jobs', command);
  await assert.rejects(runTurn(worker, fakeOperations, handler));
  const state = JobSnapshot.parse((await request('/jobs')).json());
  assert.equal(state.jobs[0]?.state, 'interrupted');
  assert.equal(state.jobs[0]?.result, null);
  assert.deepEqual(state.chat.entries.map(e => e.message.kind), ['prompt']);
  assert.equal(state.cursor, 4); // queued, prompt, running, interrupted
});

test('events tail a later commit and close on server shutdown', async t => {
  const f = await fixture(t);
  const live = await stream(f, 0);
  await f.request('/jobs', command);
  assert.equal((await live.next())?.event.type, 'job');
  assert.equal((await live.next())?.event.type, 'chat');
  await f.restart();
  assert.equal(await live.next(), null);
});

test('a capability probe is private, and a paused probe cannot dispatch after restart', async t => {
  const { request, worker, restart } = await fixture(t);
  const job = (await request('/jobs', command)).json();
  const route = '/jobs/' + job.id + '/control';
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<boolean>();
  let dispatches = 0;
  const pending = runTurn(worker, {
    available() { started.resolve(); return finish.promise; },
    async run(input, signal) {
      dispatches++;
      return fakeOperations.run(input, signal);
    },
  }, handler);
  await started.promise;
  const during = JobSnapshot.parse((await request('/jobs')).json());
  assert.equal(during.jobs[0]?.state, 'queued');
  assert.equal(during.cursor, 2);
  assert.equal((await request(route, { kind: 'pause' })).json().state, 'paused');
  finish.resolve(true);
  await pending;
  await restart();
  assert.equal((await request(route, { kind: 'resume' })).json().state, 'queued');
  await runTurn(worker, { ...fakeOperations, async probe() { return 'unknown_workflow'; } }, handler);
  const blocked = (await request('/jobs/' + job.id)).json();
  assert.equal(blocked.state, 'blocked');
  assert.equal(dispatches, 0);
  assert.equal((await request(route, { kind: 'retry', acknowledged: true, attempt: 1 })).statusCode, 409);
});

test('foreign artwork cannot be referenced from an owned project or recovered by file ID', async t => {
  const f = await fixture(t);
  const second = await fetch((await f.url()).split('/projects/')[0]! + '/projects', {
    method: 'POST', headers: { ...f.other, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Other', requestId: 'other' }),
  });
  assert.equal(second.status, 201);
  const projectId = (await second.json()).projectId;
  await artwork({ ...f, projectId });
  assert.equal((await f.request('/files/thumb')).statusCode, 404);
  assert.equal((await f.request('/jobs', { ...command, payload: { ...payload, references: ['art'] } })).statusCode, 404);
  const snapshot = JobSnapshot.parse((await f.request('/jobs')).json());
  assert.equal(snapshot.cursor, 0);
  assert.deepEqual(snapshot.chat.entries, []);
  assert.deepEqual(snapshot.jobs, []);
});
