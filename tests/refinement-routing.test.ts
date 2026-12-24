import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { hash } from '@node-rs/argon2';
import { backupPoint, type PrivateStore } from '../apps/hosted/recovery.ts';
import { creativeWorker } from '../apps/worker/creative.ts';
import { runTurn } from '../apps/worker/runner.ts';
import { getArtwork } from '../libs/artwork/index.ts';
import type { BuiltScene } from '../libs/contracts/index.ts';
import { MissingReference } from '../libs/jobs/index.ts';
import { openDatabase } from '../libs/persistence/src/index.ts';
import { insertAccount } from '../libs/projects/index.ts';
import { getJob } from '../libs/queue/index.ts';
import { checkDesignAccess, frozen, validateFrozenInputs } from '../libs/refinements/index.ts';
import { classifyRefinement, planRefinementRoute, workflowMethodLabel } from '../libs/refinements/routing.ts';
import { openScene } from '../libs/revisions/index.ts';
import { seedRedesignScene } from '../tools/trial-scene.ts';
import { redesignProvider } from './redesign-provider.ts';
import 'tsx/esm';

const { createApi } = await import('../apps/api/http.ts');

function memoryStore(objects = new Map<string, Buffer>()): PrivateStore {
  return {
    async put(key, file) { objects.set(key, await readFile(file)); },
    async get(key, file) { await writeFile(file, objects.get(key)!); },
  };
}

test('classifyRefinement distinguishes offline color, approved material changes, and excluded classes', () => {
  assert.equal(classifyRefinement('Make this cobalt blue', 'Left lantern').kind, 'color');
  assert.equal(classifyRefinement('Make the whole lantern gold', 'Left lantern').kind, 'color');

  for (const prompt of [
    'Give this lantern a green patinated bronze finish',
    'Coat the lantern in brushed bronze',
    'Give the left lantern a dark bronze finish',
    'Replace the stone finish with polished brass',
    'Change the lantern to veined ivory marble with grey veins',
    'Make the lantern weathered bronze with green patina',
    'Turn this prop into polished brass',
    'Give it a brushed copper surface',
  ]) {
    const route = classifyRefinement(prompt, 'Left lantern');
    assert.equal(route.kind, 'material', prompt);
    assert.deepEqual(route.workflow, { id: 'flux-control', version: 'v1' }, prompt);
  }

  for (const [prompt, name, reason] of [
    ['Give the left lantern alternating cobalt and ivory enamel stripes', 'Left lantern', 'pattern'],
    ['Add golden polka dots to the lantern', 'Left lantern', 'structural'],
    ['Give it a checkered marble pattern', 'Left lantern', 'pattern'],
    ['Make this brazier more ornate', 'Left lantern', 'structural'],
    ['Add a bronze finial to the top', 'Left lantern', 'structural'],
    ['Flip the bronze statue horizontally', 'Left lantern', 'structural'],
    ['Make the gown velvet', 'Left lantern', 'figure'],
    ['Turn the dress dark violet', 'Left lantern', 'figure'],
    ['Give it a weathered bronze finish', 'Aurora figure', 'figure'],
    ['Make the leaf autumn red-orange with yellow veins', 'Held-out leaf', 'unclassified'],
    ['Make it darker and moodier', 'Left lantern', 'unclassified'],
    ['Give the lantern a golden glow', 'Left lantern', 'unclassified'],
    ['Paint the bronze lantern red and blue', 'Left lantern', 'unclassified'],
    ['Make the bronze lantern red', 'Left lantern', 'unclassified'],
    ['Turn the bronze lantern 90 degrees', 'Left lantern', 'unclassified'],
    ['Give the lantern a bronze pedestal', 'Left lantern', 'unclassified'],
    ['Replace the lantern with a stone one', 'Left lantern', 'structural'],
    ['Turn the bronze lantern left', 'Left lantern', 'unclassified'],
    ['Make the bronze lantern darker', 'Left lantern', 'unclassified'],
    ['Make the bronze lantern dark', 'Left lantern', 'unclassified'],
    ['Give the bronze lantern blue highlights', 'Left lantern', 'unclassified'],
    ['Give the bronze lantern soft highlights', 'Left lantern', 'unclassified'],
    ['Give the bronze lantern a sheen', 'Left lantern', 'unclassified'],
    ['Make the stone urn look red', 'Stone urn', 'unclassified'],
  ] as const) {
    const route = classifyRefinement(prompt, name);
    assert.equal(route.kind, 'default', prompt);
    assert.equal(route.reason, reason, prompt);
    assert.deepEqual(route.workflow, { id: 'flux-variant', version: 'v4' }, prompt);
  }

  assert.equal(workflowMethodLabel('flux-control'), 'Structure Control');
  assert.equal(workflowMethodLabel('guided-mask'), undefined);
  assert.equal(workflowMethodLabel('biref-cut'), undefined);

  const target = { maskId: 'm1', effects: { shadow: 's1', glow: 'g1' },
    crop: { region: { width: 40, height: 80 }, output: { width: 40, height: 80 } } };
  assert.equal(planRefinementRoute('Weathered bronze finish', 'Left lantern', target, true).kind, 'material');
  assert.equal(planRefinementRoute('Weathered bronze finish', 'Left lantern', target, false).kind, 'default');
  assert.equal(planRefinementRoute('Weathered bronze finish', 'Left lantern', { ...target, maskId: undefined }, true).kind, 'default');
});

function leftVariant(scene: BuiltScene) {
  return scene.hierarchy.elements.flatMap(e => e.id === 'left' && 'variantId' in e ? [e.variantId] : [])[0]!;
}

async function localFixture(t: TestContext, options: { hosted?: boolean; privateDev?: boolean; optOut?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'routing-'));
  const artworkRoot = join(dir, 'art');
  const db = openDatabase(join(dir, 'scenerra.sqlite'));
  const origin = options.hosted || options.privateDev ? 'https://studio.example' : 'http://127.0.0.1:4200';
  if (options.privateDev) {
    mkdirSync(join(dir, 'dist/harness/assets'), { recursive: true });
    writeFileSync(join(dir, 'REVISION'), 'a'.repeat(40));
    writeFileSync(join(dir, 'dist/harness/index.html'), '<script type="module" src="/assets/index-test.js"></script>');
    writeFileSync(join(dir, 'dist/harness/assets/index-test.js'), 'export {}');
  }
  const app = await createApi({
    db, origin, key: randomBytes(32), artworkRoot,
    ...(!options.hosted && !options.privateDev && !options.optOut && { localMaterialRouting: true }),
    ...(options.privateDev ? { privateDevRoot: dir, privateDevGenerationUser: 'artist' } : {}),
  });
  t.after(async () => {
    await app.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const digest = await hash('test');
  const ownerId = db.write(tx => insertAccount(tx, 'artist', digest));
  const scope = await seedRedesignScene(db, dir, ownerId);
  const guest = await app.inject('/session');
  const headers = (response: typeof guest) => ({
    origin,
    cookie: String(response.headers['set-cookie']).split(';')[0]!,
    'x-csrf-token': String(response.json().csrfToken),
  });
  const login = await app.inject({ method: 'POST', url: '/session', headers: headers(guest),
    payload: { username: 'artist', password: 'test' } });
  assert.equal(login.statusCode, 200);
  const artist = headers(login);
  const base = '/projects/' + scope.projectId;
  const scene = db.read(tx => openScene(tx, scope).scene);
  assert.equal(scene.state, 'built');
  const target = {
    revisionId: scene.revisionId,
    elementId: 'left',
    variantId: leftVariant(scene),
  };
  const submit = (requestId: string, prompt: string) => app.inject({
    method: 'POST', url: base + '/refinements', headers: artist,
    payload: { requestId, payload: { kind: 'refine', ...target, change: { kind: 'prompt', prompt } } },
  });
  return { dir, artworkRoot, db, app, scope, target, base, artist, login: login.json(), submit };
}

test('local default routing runs Structure Control for material prompts and preserves existing routes', async t => {
  const { dir, artworkRoot, db, scope, submit, login } = await localFixture(t);
  assert.equal(login.localMaterialRouting, true);

  const server = await redesignProvider(true);
  t.after(server.close);
  const worker = creativeWorker(db, artworkRoot, { localMaterialRouting: true });
  const provider = worker.provider(server.origin);

  // Kontext stays disabled under localMaterialRouting (only Control is allowed).
  assert.equal(await provider.probe({ id: 'flux-control', version: 'v1' }), 'ready');
  assert.equal(await provider.probe({ id: 'flux-kontext', version: 'v1' }), 'unknown_workflow');

  // 1. Qualifying material prompt -> flux-control/v1 with frozen designRun.
  const mat = await submit('mat-1', 'Give this lantern a green patinated bronze finish');
  assert.equal(mat.statusCode, 201);
  const matJobId = mat.json().id;
  const matSpec = db.read(tx => frozen(tx, scope.projectId, matJobId));
  assert.deepEqual(matSpec.workflow, { id: 'flux-control', version: 'v1' });
  assert.equal(matSpec.designRun?.processing, 'design-control-v1');
  await runTurn(db, provider, worker.handler);
  const matJob = db.read(tx => getJob(tx, scope.projectId, matJobId))!;
  assert.equal(matJob.state, 'completed');
  const matCandidate = db.read(tx => getArtwork(tx, scope.projectId,
    (matJob.checkpoint as { candidate: string }).candidate));
  assert.deepEqual(matCandidate.workflow, { id: 'flux-control', version: 'v1' });

  // 2. Precise offline color -> guided-color/v1 (offline, no provider call).
  const beforeRequests = server.requests;
  const col = await submit('col-1', 'Make this cobalt blue');
  assert.equal(col.statusCode, 201);
  const colJobId = col.json().id;
  assert.deepEqual(db.read(tx => frozen(tx, scope.projectId, colJobId)).workflow, { id: 'guided-color', version: 'v1' });
  await runTurn(db, provider, worker.handler);
  assert.equal(db.read(tx => getJob(tx, scope.projectId, colJobId))?.state, 'completed');
  assert.equal(server.requests, beforeRequests);

  // 3. Structural, pattern, figure, and unclassified prompts -> flux-variant/v4.
  for (const [id, prompt] of [
    ['struct-1', 'Make this lantern more ornate'],
    ['pattern-1', 'Give the left lantern alternating cobalt and ivory enamel stripes'],
    ['figure-1', 'Make the gown velvet'],
    ['other-1', 'Make it darker and moodier'],
  ] as const) {
    const res = await submit(id, prompt);
    assert.equal(res.statusCode, 201);
    const jobId = res.json().id;
    assert.deepEqual(db.read(tx => frozen(tx, scope.projectId, jobId)).workflow, { id: 'flux-variant', version: 'v4' }, prompt);
    await runTurn(db, provider, worker.handler);
    assert.equal(db.read(tx => getJob(tx, scope.projectId, jobId))?.state, 'completed', prompt);
  }

  // Backup/restore validation accepts all frozen specs and published candidates.
  await backupPoint(dir, memoryStore());
});

test('partial and total failures keep Original intact and do not break other routes', async t => {
  const { artworkRoot, db, scope, submit } = await localFixture(t);
  const server = await redesignProvider(true);
  t.after(server.close);
  const worker = creativeWorker(db, artworkRoot, { localMaterialRouting: true });
  const provider = worker.provider(server.origin);

  // Partial failure: ControlNet model missing blocks flux-control/v1 before upload,
  // while flux-variant/v4 and offline color still succeed.
  server.unavailable.add('/models/controlnet');
  const blocked = await submit('mat-blocked', 'Give it a weathered bronze finish');
  assert.equal(blocked.statusCode, 201);
  const blockedId = blocked.json().id;
  await runTurn(db, provider, worker.handler);
  const blockedJob = db.read(tx => getJob(tx, scope.projectId, blockedId))!;
  assert.equal(blockedJob.state, 'blocked');
  assert.equal(blockedJob.blockedReason, 'missing_dependency');

  const fallback = await submit('v4-ok', 'Make it darker and moodier');
  assert.equal(fallback.statusCode, 201);
  await runTurn(db, provider, worker.handler);
  assert.equal(db.read(tx => getJob(tx, scope.projectId, fallback.json().id))?.state, 'completed');

  // Total failure: provider offline leaves job waiting, Original unchanged.
  server.unavailable.clear();
  server.offline = true;
  const waiting = await submit('mat-offline', 'Give it a polished brass surface');
  assert.equal(waiting.statusCode, 201);
  await runTurn(db, provider, worker.handler);
  assert.equal(db.read(tx => getJob(tx, scope.projectId, waiting.json().id))?.state, 'waiting');
});

test('a loopback API that did not opt in keeps material prompts on the standard variant', async t => {
  const { db, scope, submit, login } = await localFixture(t, { optOut: true });
  assert.equal(login.localMaterialRouting, undefined);
  const res = await submit('no-opt-in', 'Give this lantern a green patinated bronze finish');
  assert.equal(res.statusCode, 201);
  assert.deepEqual(db.read(tx => frozen(tx, scope.projectId, res.json().id)).workflow,
    { id: 'flux-variant', version: 'v4' });
});

test('the material grant covers only jobs routed by default', async t => {
  const { artworkRoot, db, scope, submit } = await localFixture(t);
  const routed = await submit('routed', 'Give it a weathered bronze finish');
  const jobId = routed.json().id;
  const spec = db.read(tx => frozen(tx, scope.projectId, jobId));
  assert.equal(spec.routed, true);
  // A restored fixed-family trial job has the same workflow but no grant.
  const { routed: _, ...trial } = spec;
  db.write(tx => tx.run('UPDATE refinements SET spec=? WHERE project=? AND job=?',
    JSON.stringify(trial), scope.projectId, jobId));
  assert.throws(() => db.write(tx => checkDesignAccess(tx, scope.projectId, jobId, undefined, true)));
  const worker = creativeWorker(db, artworkRoot, { localMaterialRouting: true });
  let calls = 0;
  const spy = async (): Promise<never> => { calls++; throw new Error('unexpected provider traffic'); };
  await runTurn(db, { available: spy, probe: spy, run: spy }, worker.handler);
  assert.equal(calls, 0);
  assert.equal(db.read(tx => getJob(tx, scope.projectId, jobId))?.blockedReason, 'unknown_workflow');
});

test('a saved grant must match how the job was submitted', async t => {
  const { db, scope, submit } = await localFixture(t);
  const jobId = (await submit('stripes', 'Add bronze stripes')).json().id;
  const spec = db.read(tx => frozen(tx, scope.projectId, jobId));
  assert.equal(spec.routed, undefined);
  const control = { ...spec, workflow: { id: 'flux-control', version: 'v1' },
    designRun: { model: 'flux1-dev-fp8.safetensors', processing: 'design-control-v1', seed: 1 } };
  const job = db.read(tx => getJob(tx, scope.projectId, jobId))!;
  assert.throws(() => db.read(tx => validateFrozenInputs(tx, job, { ...control, routed: true })), MissingReference);
});

test('hosted API and hosted worker strictly exclude local material routing per D55', async t => {
  for (const options of [{ hosted: true }, { privateDev: true }]) {
    const { db, artworkRoot, scope, submit, login } = await localFixture(t, options);
    assert.equal(login.localMaterialRouting, undefined);

    // Material prompt on hosted API stays on flux-variant/v4.
    const res = await submit('hosted-mat', 'Give this lantern a green patinated bronze finish');
    assert.equal(res.statusCode, 201);
    assert.deepEqual(db.read(tx => frozen(tx, scope.projectId, res.json().id)).workflow,
      { id: 'flux-variant', version: 'v4' });

    // Hosted API refuses explicit localMaterialRouting opt-in.
    await assert.rejects(createApi({
      db, origin: 'https://hosted.example', key: randomBytes(32), artworkRoot, localMaterialRouting: true,
    }), /local API/);
  }

  // Hosted worker rejects non-loopback provider for localMaterialRouting and blocks restored flux-control jobs.
  const { db, artworkRoot, scope, submit } = await localFixture(t);
  const mat = await submit('restored-mat', 'Give this lantern a green patinated bronze finish');
  assert.equal(mat.statusCode, 201);
  const jobId = mat.json().id;
  assert.deepEqual(db.read(tx => frozen(tx, scope.projectId, jobId)).workflow, { id: 'flux-control', version: 'v1' });

  const localWorker = creativeWorker(db, artworkRoot, { localMaterialRouting: true });
  assert.throws(() => localWorker.provider('http://192.0.2.1:8188'), /loopback/);

  const hostedWorker = creativeWorker(db, artworkRoot);
  let calls = 0;
  const spy = async (): Promise<never> => { calls++; throw new Error('unexpected provider traffic'); };
  await runTurn(db, { available: spy, probe: spy, run: spy }, hostedWorker.handler);
  assert.equal(calls, 0);
  const job = db.read(tx => getJob(tx, scope.projectId, jobId))!;
  assert.equal(job.state, 'blocked');
  assert.equal(job.blockedReason, 'unknown_workflow');
});
