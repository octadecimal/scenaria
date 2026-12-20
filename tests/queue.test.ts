import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { EventEnvelope, type ImageOperations, type OperationResult } from '../libs/contracts/index.ts';
import { eventsAfter, openDatabase } from '../libs/persistence/src/index.ts';
import {
  claimNext, controlJob, enqueue, getJob, projectJobs, queueMigrations, retryWarning, settle, type Control,
} from '../libs/queue/index.ts';
import { approval, fakeOperations } from '../libs/testing/index.ts';
import { runTurn, runWorker, type Handler } from '../apps/worker/runner.ts';

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'scenerra-queue-'));
  const path = join(root, 'queue.sqlite');
  const db = openDatabase(path);
  db.migrate(queueMigrations);
  db.write(tx => {
    tx.run('CREATE TABLE scene(revision INTEGER, locked INTEGER)');
    tx.run('INSERT INTO scene VALUES (1, 0)');
    tx.run('CREATE TABLE published(id TEXT)');
  });
  t.after(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });
  const submit = (requestId = 'build', projectId = 'p') =>
    db.write(tx => enqueue(tx, projectId, requestId, { revision: 1, prompt: 'garden' }));
  const read = (id: string, project = 'p') => db.read(tx => getJob(tx, project, id)!);
  const control = (id: string, command: Control) =>
    db.write(tx => controlJob(tx, 'p', id, command));
  const published = () => db.read(tx => tx.all('SELECT id FROM published').map(row => row.id));
  const events = () => db.read(tx => eventsAfter(tx, 'p', 0).map(({ sequence, payload }) =>
    EventEnvelope.parse({ sequence, projectId: 'p', event: JSON.parse(payload) }).event));
  return { path, db, submit, read, control, published, events };
}

const handler: Handler = {
  input: () => ({
    workflow: { id: 'garden', version: 'v1' },
    operation: { kind: 'concept', dimensions: approval.source, references: [], prompt: 'garden' },
  }),
  async prepare(job, result) {
    assert.equal(result.rgba.length, approval.source.width * approval.source.height * 4);
    return { kind: 'advance', progress: 1, checkpoint: { asset: job.requestId } };
  },
  canPublish(tx) {
    return !!tx.get('SELECT 1 FROM scene WHERE revision = 1 AND locked = 0');
  },
  publish(tx, job) {
    tx.run('INSERT INTO published VALUES (?)', job.requestId);
  },
};

test('deduplication is per project, compares JSON structurally and rolls back with the command', t => {
  const { db, submit, events } = fixture(t);
  const job = submit();
  assert.deepEqual(db.write(tx => enqueue(tx, 'p', 'build', { prompt: 'garden', revision: 1 })), job);
  assert.notEqual(submit('build', 'other').id, job.id);
  assert.deepEqual(db.read(tx => projectJobs(tx, 'p')), [job]);
  assert.equal(db.read(tx => getJob(tx, 'other', job.id)), undefined);
  assert.throws(() => db.write(tx => enqueue(tx, 'p', 'build', { revision: 2 })), /payload/);
  assert.throws(() => db.write(tx => {
    enqueue(tx, 'p', 'new', {});
    throw new Error('rollback');
  }), /rollback/);
  assert.deepEqual(events(), [{ type: 'job', jobId: job.id, state: 'queued', progress: 0 }]);
});

test('an old claim cannot commit under a replacement attempt or the next turn', t => {
  const { db, submit, read, control, published } = fixture(t);
  const { id } = submit();
  const claim = () => db.write(tx => claimNext(tx, 0)!);
  const old = claim();
  db.write(tx => settle(tx, old, { kind: 'interrupted' }, handler, 0));
  control(id, { kind: 'retry', attempt: 1, acknowledged: true });
  const replacement = claim();
  const advance = (token: typeof old) => db.write(tx => settle(tx, token,
    { kind: 'advance', progress: 0.5, checkpoint: 'plate' }, handler, 0));
  assert.equal(advance(old), undefined);
  advance(replacement);
  const current = claim();
  assert.equal(advance(replacement), undefined);
  assert.equal(read(id).claim, current.claim);
  assert.deepEqual(published(), ['build']);
});

test('two independent worker processes race for one eligible job', async t => {
  const { path, submit, events, published } = fixture(t);
  submit();
  const children = [1, 2].map(() =>
    fork(new URL('./queue-contender.ts', import.meta.url), [path], { execArgv: [] }));
  const exits = children.map(child => once(child, 'exit'));
  try {
    await Promise.all(children.map(child => once(child, 'message', { signal: AbortSignal.timeout(10000) })));
    for (const child of children) child.send('go');
    assert.deepEqual(await Promise.all(exits), [[0, null], [0, null]]);
    assert.deepEqual(published(), ['build']);
    assert.deepEqual(events().map(e => e.type === 'job' && e.state), ['queued', 'running', 'completed']);
  } finally {
    for (const child of children) if (child.exitCode === null) child.kill();
    await Promise.all(exits);
  }
});

test('a boundary pause yields to another project and resumes with the saved checkpoint', async t => {
  const { db, submit, read, control, published } = fixture(t);
  const { id } = submit();
  await runTurn(db, fakeOperations, {
    ...handler,
    async prepare() {
      control(id, { kind: 'pause' });
      return { kind: 'advance', progress: 0.5, checkpoint: { asset: 'plate' } };
    },
  });
  assert.equal(read(id).state, 'paused');
  assert.equal(read(id).progress, 0.5);
  submit('other', 'another-owner');
  await runTurn(db, fakeOperations, handler);
  assert.equal(await runTurn(db, fakeOperations, handler), false);
  control(id, { kind: 'resume' });
  await runTurn(db, fakeOperations, {
    ...handler,
    input(job) {
      assert.deepEqual(job.checkpoint, { asset: 'plate' });
      return handler.input(job);
    },
  });
  assert.deepEqual(published(), ['build', 'other', 'build']);
  assert.deepEqual(read(id).checkpoint, { asset: 'build' });
  assert.equal(read(id).state, 'completed');
  assert.throws(() => control(id, { kind: 'cancel' }));
});

for (const change of ['revision = 2', 'locked = 1']) {
  test(`a refinement between turns prevents stale review publication after ${change}`, async t => {
    const { db, submit, read, published } = fixture(t);
    const { id } = submit();
    await runTurn(db, fakeOperations, {
      ...handler,
      async prepare() {
        submit('refine');
        return { kind: 'advance', progress: 0.5, checkpoint: 'initial' };
      },
    });
    await runTurn(db, fakeOperations, {
      ...handler,
      publish(tx, job, step) {
        handler.publish(tx, job, step);
        tx.run('UPDATE scene SET ' + change);
      },
    });
    await runTurn(db, fakeOperations, handler);
    assert.deepEqual(published(), ['build', 'refine']);
    assert.equal(read(id).state, 'blocked');
    assert.equal(read(id).checkpoint, 'initial');
  });
}

test('offline probes back off durably and the worker alone resumes only uncancelled work', async t => {
  const { db, path, submit, read, control, published } = fixture(t);
  const { id } = submit();
  const second = submit('cancel-me');
  const offline = { ...fakeOperations, async available() { return false; } };
  await runTurn(db, offline, handler, { now: () => 0 });
  await runTurn(db, offline, handler, { now: () => 0 });
  const first = read(id);
  assert.equal(first.state, 'waiting');
  assert.ok(first.readyAt > 0);
  control(second.id, { kind: 'cancel' });
  assert.equal(await runTurn(db, fakeOperations, handler, { now: () => 1 }), false);
  await runTurn(db, offline, handler, { now: () => first.readyAt });
  assert.ok(read(id).readyAt > 2 * first.readyAt);
  assert.equal(read(id).retries, 0);
  const worker = openDatabase(path);
  const stop = new AbortController();
  try {
    await runWorker(worker, fakeOperations, {
      ...handler,
      publish(tx, job, step) {
        handler.publish(tx, job, step);
        stop.abort();
      },
    }, AbortSignal.any([stop.signal, AbortSignal.timeout(3000)]), { now: () => 100000 });
  } finally {
    worker.close();
  }
  assert.equal(read(id).state, 'completed');
  assert.equal(read(second.id).state, 'cancelled');
  assert.deepEqual(published(), ['build']);
});

test('cancellation while probing or preparing fences dispatch and final publication', async t => {
  const { db, submit, control, read, published } = fixture(t);
  const { id } = submit();
  let dispatched = false;
  await runTurn(db, {
    async available() { control(id, { kind: 'cancel' }); return true; },
    async run(...args) { dispatched = true; return fakeOperations.run(...args); },
  }, handler);
  assert.equal(dispatched, false);
  const next = submit('later');
  await runTurn(db, fakeOperations, {
    ...handler,
    async prepare(...args) {
      control(next.id, { kind: 'cancel' });
      return handler.prepare(...args);
    },
  });
  assert.equal(read(next.id).state, 'cancelled');
  assert.deepEqual(published(), []);
});

test('timeout interrupts without resubmission, explicit retry fences late work and preserves progress', async t => {
  const { db, submit, read, control, published } = fixture(t);
  const { id } = submit();
  await runTurn(db, fakeOperations, {
    ...handler, async prepare() { return { kind: 'advance', progress: 0.5, checkpoint: 'first' }; },
  });
  const late = Promise.withResolvers<OperationResult>();
  let original!: OperationResult;
  await runTurn(db, {
    ...fakeOperations,
    async run(input, signal) {
      original = await fakeOperations.run(input, signal);
      return late.promise;
    },
  }, handler, { timeoutMs: 50 });
  assert.equal(read(id).state, 'interrupted');
  assert.equal(read(id).retries, 0);
  assert.equal(await runTurn(db, fakeOperations, handler), false);
  assert.match(retryWarning, /still.*run/i);
  assert.throws(() => control(id, { kind: 'retry', attempt: 1, acknowledged: false }));
  const retry = { kind: 'retry', attempt: 1, acknowledged: true } as const;
  control(id, retry);
  assert.throws(() => control(id, retry));
  assert.equal(read(id).attempt, 2);
  await runTurn(db, fakeOperations, {
    ...handler,
    async prepare(job, result) {
      assert.notEqual(result.requestId, original.requestId);
      assert.equal(job.checkpoint, 'first');
      late.resolve(original);
      return handler.prepare(job, result);
    },
  });
  assert.equal(read(id).state, 'completed');
  assert.deepEqual(published(), ['build', 'build']);
});

test('lost replies and uncertain dispatches can be dismissed without losing a saved step', async t => {
  const { db, submit, read, control, published } = fixture(t);
  for (const error of [new Error('lost reply'), { kind: 'interrupted' }]) {
    const { id } = submit('review-' + published().length);
    await runTurn(db, fakeOperations, {
      ...handler, async prepare() { return { kind: 'advance', progress: 0.5, checkpoint: 'first' }; },
    });
    await runTurn(db, { ...fakeOperations, async run() { throw error; } }, handler);
    assert.equal(read(id).state, 'interrupted');
    control(id, { kind: 'dismiss' });
    assert.equal(read(id).state, 'cancelled');
    assert.equal(read(id).checkpoint, 'first');
  }
});

test('confirmed no dispatch waits, confirmed failure and rejected results exhaust two retries', async t => {
  const { db, submit, read, published } = fixture(t);
  const { id } = submit();
  const failing = (kind: string): ImageOperations => ({
    ...fakeOperations, async run() { throw Object.assign(new Error(), { kind }); },
  });
  await runTurn(db, failing('unavailable'), handler, { now: () => 0 });
  assert.equal(read(id).state, 'waiting');
  assert.equal(read(id).retries, 0);
  await runTurn(db, failing('failed'), handler);
  await runTurn(db, {
    ...fakeOperations,
    async run(...args) { return { ...await fakeOperations.run(...args), requestId: 'wrong' }; },
  }, handler);
  assert.equal(read(id).retries, 2);
  await runTurn(db, fakeOperations, { ...handler, async prepare() { return { kind: 'reject' }; } });
  assert.equal(read(id).state, 'failed');
  assert.equal(await runTurn(db, fakeOperations, handler), false);
  assert.deepEqual(published(), []);
});

test('the six-retry job budget survives successful step boundaries', async t => {
  const { db, submit, read } = fixture(t);
  const { id } = submit();
  const reject: Handler = { ...handler, async prepare() { return { kind: 'reject' }; } };
  for (const progress of [0.2, 0.4, 0.6]) {
    await runTurn(db, fakeOperations, reject);
    await runTurn(db, fakeOperations, reject);
    await runTurn(db, fakeOperations, {
      ...handler, async prepare() { return { kind: 'advance', progress, checkpoint: progress }; },
    });
  }
  await runTurn(db, fakeOperations, reject);
  assert.equal(read(id).retries, 6);
  assert.equal(read(id).state, 'failed');
  assert.equal(read(id).checkpoint, 0.6);
});

test('a pause received during the availability probe stops before dispatch', async t => {
  const { db, submit, read, control } = fixture(t);
  const { id } = submit();
  let dispatched = false;
  await runTurn(db, {
    async available() { control(id, { kind: 'pause' }); return true; },
    async run(...args) { dispatched = true; return fakeOperations.run(...args); },
  }, handler);
  assert.equal(dispatched, false);
  assert.equal(read(id).state, 'paused');
  assert.equal(read(id).retries, 0);
});

test('another connection can cancel an unresponsive provider and release the worker', async t => {
  const { db, path, submit, read, published } = fixture(t);
  const { id } = submit();
  const api = openDatabase(path);
  let aborted = false;
  try {
    await runTurn(db, {
      ...fakeOperations,
      async run(_input, signal) {
        api.write(tx => controlJob(tx, 'p', id, { kind: 'cancel' }));
        signal.addEventListener('abort', () => { aborted = true; });
        return new Promise<never>(() => {});
      },
    }, handler, { timeoutMs: 3000 });
  } finally {
    api.close();
  }
  assert.equal(aborted, true);
  assert.equal(read(id).state, 'cancelled');
  assert.deepEqual(published(), []);
});

test('a publication error rolls back the result and never retries blindly', async t => {
  const { db, read, submit, events, published } = fixture(t);
  const { id } = submit();
  await assert.rejects(runTurn(db, fakeOperations, {
    ...handler,
    publish(...args) {
      handler.publish(...args);
      throw new Error('commit failure');
    },
  }), /commit failure/);
  assert.deepEqual(published(), []);
  assert.equal(read(id).checkpoint, null);
  assert.deepEqual(events().map(e => e.type === 'job' && e.state), ['queued', 'running', 'interrupted']);
});

test('request payloads cannot silently lose keys on persistence', t => {
  const { db } = fixture(t);
  assert.throws(() => db.write(tx => enqueue(tx, 'p', 'a', { ['__proto__']: 'discarded' })));
});
