import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { hash } from '@node-rs/argon2';
import { openDatabase } from '../libs/persistence/src/index.ts';
import { createProject, insertAccount } from '../libs/projects/index.ts';
import { editScene, initialize, openScene } from '../libs/revisions/index.ts';
import { scene } from '../libs/testing/scenes.ts';
import type { Edit } from '../libs/scene/index.ts';
import { seedArtwork } from './revision-fixture.ts';
import sharp from 'sharp';
import { BuiltScene, RetryElement, type ImageOperations, type OperationResult } from '../libs/contracts/index.ts';
import { drawScene, transformPoint } from '../libs/scene/index.ts';
import { endpoint } from '../libs/provider/tests/endpoint.ts';
import { runTurn } from '../apps/worker/runner.ts';
import { syntheticImages } from '../libs/testing/images.ts';
import { appendChat, chatHistory, publishResult, submitJob } from '../libs/jobs/index.ts';
import { claimNext, getJob, settle } from '../libs/queue/index.ts';
import { selectLayerWorkflow } from '../libs/provider/index.ts';
import { refinementHandler, refinementResolver } from '../apps/worker/refinements.ts';
import { layerProvider } from '../apps/worker/layer-provider.ts';
import { backupPoint, restorePoint, type PrivateStore } from '../apps/hosted/recovery.ts';
import { applyCandidate, candidate, frozen } from '../libs/refinements/index.ts';
import { artworkStore } from '../libs/artwork/index.ts';
import 'tsx/esm';

const { createApi } = await import('../apps/api/http.ts');

async function fixture(t: TestContext, nested = false) {
  const dir = mkdtempSync(join(tmpdir(), 'refine-'));
  const artworkRoot = join(dir, 'art');
  const db = openDatabase(join(dir, 'scenerra.sqlite'));
  const origin = 'https://studio.example';
  const app = await createApi({ db, origin, key: randomBytes(32), artworkRoot });
  t.after(async () => {
    await app.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const password = 'test';
  const digest = await hash(password);
  const ownerId = db.write(tx => insertAccount(tx, 'artist', digest));
  db.write(tx => insertAccount(tx, 'stranger', digest));
  const { projectId, sceneId } = db.write(tx => createProject(tx, ownerId, {
    name: 'Garden', requestId: 'garden',
  }).project);
  async function login(username: string) {
    const guest = await app.inject('/session');
    function headers(response: typeof guest) {
      return { origin, cookie: String(response.headers['set-cookie']).split(';')[0]!,
        'x-csrf-token': String(response.json().csrfToken) };
    }
    const response = await app.inject({ method: 'POST', url: '/session', headers: headers(guest),
      payload: { username, password } });
    assert.equal(response.statusCode, 200);
    return headers(response);
  }
  const artist = await login('artist');
  const stranger = await login('stranger');
  const { plan, command } = await seedArtwork(db, dir, projectId, sceneId, 'left-2', syntheticImages(), record => {
    const { crop, sourceId, assetId } = record.variant;
    const source = { sourceId, dimensions: crop.source };
    if (assetId === 'plate') {
      record.workflow = { id: 'flux-plate', version: 'v1' };
      record.settings.operation = { ...source, kind: 'inpaint', prompt: 'Empty garden',
        regions: [{ x: 6, y: 84, width: 40, height: 80 }] };
    } else {
      record.workflow = selectLayerWorkflow('extract');
      if (assetId === 'right') record.workflow.version = 'unavailable';
      record.settings.operation = { ...source, kind: 'extract', region: crop.region };
    }
  });
  const scope = { ownerId, projectId };
  if (nested) {
    command.document = { ...scene(true), projectId, sceneId };
    plan.roots = command.document.hierarchy.roots;
    plan.elements = [...plan.elements, { id: 'pair', kind: 'group', name: 'Lantern pair', children: ['left', 'right'] }];
  }
  const first = db.write(tx => initialize(tx, scope, plan, command, 'build')).scene;
  const url = '/projects/' + projectId;
  const post = (path: string, payload: object, headers = artist) =>
    app.inject({ method: 'POST', url: url + path, payload, headers });
  const get = (path: string, headers = artist) => app.inject({ url: url + path, headers });
  const target = { revisionId: first.revisionId, elementId: 'left', variantId: 'left-1' };
  const mask = {
    requestId: 'edge', sourceId: 'painting', maskId: 'left-cutout',
    payload: { kind: 'refine', ...target, change: { kind: 'mask', marks: [
      { mode: 'keep', radius: 2, points: [{ x: 4, y: 93 }] },
      { mode: 'remove', radius: 1, points: [{ x: 26, y: 104 }] },
    ] } },
  };
  async function turn(png: Buffer, during?: () => Promise<void>, alter?: (result: OperationResult) => void) {
    const server = await endpoint(t, png, 'flux1-dev-fp8.safetensors');
    const adapter = layerProvider(db, server.origin, refinementResolver(db, artworkRoot));
    const provider: ImageOperations = { ...adapter, async run(input, signal) {
      const result = await adapter.run(input, signal);
      alter?.(result);
      await during?.();
      return result;
    } };
    assert.ok(await runTurn(db, provider, refinementHandler(db, artworkRoot)));
    return server;
  }
  function flag(elementId: string, revisionId = first.revisionId) {
    const job = db.write(tx => submitJob(tx, projectId, randomUUID(), { kind: 'build', approval: plan, references: [] }));
    const claim = db.write(tx => claimNext(tx, Date.now()))!;
    assert.equal(claim.id, job.id);
    const issueId = randomUUID();
    db.write(tx => settle(tx, claim, { kind: 'advance', progress: 1, checkpoint: null }, {
      canPublish: () => true,
      publish(tx) {
        publishResult(tx, projectId, job.id, { kind: 'build', revisionId, previews: [] });
        appendChat(tx, projectId, job.id, { kind: 'issue', issueId, elementId, text: 'Review edges' });
      },
    }, Date.now()));
    return (options: object = {}) => post('/jobs/' + job.id + '/control',
      { kind: 'retryElement', elementId, issueId, requestId: randomUUID(), ...options });
  }
  return { dir, db, artworkRoot, scope, first, mask, target, post, get, stranger, turn, flag };
}

test('only the owner can submit marks against the matching full source and mask', async t => {
  const { post, mask, stranger, get } = await fixture(t);
  const send = (input: object) => post('/refinements', input);
  const excess = structuredClone(mask);
  excess.payload.change.marks[0]!.points = Array(16385).fill({ x: 12, y: 100 });
  assert.equal((await send(excess)).statusCode, 400);
  assert.equal((await post('/refinements', mask, stranger)).statusCode, 404);
  for (const changes of [{ sourceId: 'foreign' }, { maskId: 'right-cutout' },
    { payload: { ...mask.payload, elementId: 'right' } }]) {
    assert.equal((await send({ ...mask, ...changes })).statusCode, 404);
  }
  for (const x of [-1, 320]) {
    const invalid = structuredClone(mask);
    invalid.payload.change.marks[0]!.points[0]!.x = x;
    assert.equal((await send(invalid)).statusCode, 400);
  }
  const sent = await send(mask);
  assert.equal(sent.statusCode, 201, sent.body);
  assert.deepEqual((await send(mask)).json(), sent.json());
  assert.equal((await send({ ...mask, workflow: 'latest' })).statusCode, 409);
  assert.equal((await get('/jobs')).json().jobs.length, 1);
});

test('an edge correction and a new design follow the moved anchor and survive reopening', async t => {
  const { dir, post, get, mask, first, stranger, turn, flag, scope } = await fixture(t);
  const edit = async (target: string, edit: object) => {
    const expectedRevision = (await get('/scene')).json().scene.revisionId;
    const response = await post('/scene/commands', {
      command: { commandId: randomUUID(), expectedRevision, target, edit },
    });
    assert.equal(response.statusCode, 201, response.body);
    return BuiltScene.parse(response.json().scene);
  };
  await edit('left-shadow', { type: 'MoveElement', position: { x: 3, y: 5 } });
  await edit('left-glow', { type: 'AdjustEffect', tint: '#abcdef', opacity: 0.37 });
  const manual = await edit('left', { type: 'SetPivot', variantId: 'left-1', pivot: { x: 13, y: 75 } });
  mask.payload.revisionId = manual.revisionId;
  const job = (await post('/refinements', mask)).json();
  const details = (await get('/refinements/' + job.id)).json();
  assert.equal(details.operation.maskId, 'left-cutout');
  assert.deepEqual(details.operation.marks, mask.payload.change.marks);
  assert.deepEqual(details.workflow, selectLayerWorkflow('refine'));
  assert.equal((await get('/candidates/unknown')).statusCode, 404);
  assert.equal((await post('/candidates/apply', {})).statusCode, 400);
  assert.equal((await get('/refinements/' + job.id, stranger)).statusCode, 404);
  assert.equal((await get('/scene')).json().scene.variants.length, first.variants.length);
  const original = syntheticImages().get('left-1')!;
  const coverage = Buffer.alloc(44 * 80);
  for (let i = 0; i < 40 * 80; i++) coverage[Math.floor(i / 40) * 44 + 4 + i % 40] = original[i * 4 + 3]!;
  coverage[9 * 44 + 2] = 255;
  coverage[20 * 44 + 24] = 0;
  const matte = await sharp(coverage, { raw: { width: 44, height: 80, channels: 1 } })
    .withMetadata().png().toBuffer();
  await turn(matte, async () => {
    await edit('left', { type: 'MoveElement', position: { x: 81, y: 144 } });
  });
  const moved = BuiltScene.parse((await get('/scene')).json().scene);
  assert.equal(moved.variants.length, 4);
  const result = (await get('/jobs/' + job.id)).json();
  assert.equal(result.state, 'completed', JSON.stringify(result));
  const candidateId = result.result.variantId;
  assert.equal((await get('/candidates/' + candidateId, stranger)).statusCode, 404);
  const item = (await get('/candidates/' + candidateId)).json();
  assert.equal(item.current, 'left-1');
  const bypass = await post('/scene/commands', { command: {
    commandId: 'bypass', expectedRevision: moved.revisionId, target: 'left',
    edit: { type: 'SelectVariant', variantId: candidateId, variant: item.artwork.variant },
  } });
  assert.equal(bypass.statusCode, 404);
  assert.equal(item.artwork.settings.lightingClearance, 'tight');
  const originalFile = await get('/files/' + item.artwork.settings.originalId);
  assert.equal(originalFile.statusCode, 200);
  assert.equal((await sharp(originalFile.rawPayload).metadata()).exif, undefined);
  assert.ok((await get('/jobs')).json().chat.entries.some((e: { message: { kind: string } }) => e.message.kind === 'issue'));
  assert.equal(item.artwork.variant.crop.region.x, 2);
  assert.deepEqual(item.pivot, { x: 17, y: 75 });
  const pixels = async (id: string) => sharp((await get('/files/' + id)).rawPayload).ensureAlpha().raw().toBuffer();
  const corrected = await pixels(candidateId);
  assert.equal(corrected[(9 * 44 + 2) * 4 + 3], 255);
  assert.equal(corrected[(20 * 44 + 24) * 4 + 3], 0);
  const apply = { requestId: 'apply', elementId: 'left', revisionId: moved.revisionId,
    variantId: 'left-1', candidateId };
  assert.equal((await post('/candidates/apply', { ...apply, elementId: 'right' })).statusCode, 404);
  const response = await post('/candidates/apply', apply);
  assert.equal(response.statusCode, 201, response.body);
  assert.deepEqual((await post('/candidates/apply', apply)).json(), response.json());
  const changed = BuiltScene.parse(response.json().scene);
  const sprite = (scene: BuiltScene, id: string) => drawScene(scene).sprites.find(s => s.elementId === id)!;
  assert.deepEqual(transformPoint(sprite(changed, 'left-art').transform, { x: 17, y: 75 }), { x: 81, y: 144 });
  assert.deepEqual(sprite(changed, 'left-shadow').imageId, item.artwork.variant.effects.shadow);
  assert.deepEqual(sprite(changed, 'left-glow').imageId, item.artwork.variant.effects.glow);
  assert.deepEqual(changed.layouts, moved.layouts);
  const prompt = '  Give this lantern a tall stepped roof  ';
  const design = await post('/refinements', { requestId: 'design', payload: {
    kind: 'refine', elementId: 'left', revisionId: changed.revisionId, variantId: candidateId,
    change: { kind: 'prompt', prompt },
  } });
  assert.equal(design.statusCode, 201, design.body);
  const server = await turn(await designPng());
  const next = (await get('/jobs/' + design.json().id)).json();
  assert.equal(next.state, 'completed', JSON.stringify(next));
  assert.equal((await server.submitted).prompt['2']!.inputs.text, prompt);
  const designId = next.result.variantId;
  const generated = await pixels(designId);
  assert.notDeepEqual(generated, corrected);
  assert.ok(generated[4 * (5 * 44 + 12) + 3]! > 200);
  assert.equal(corrected[4 * (5 * 44 + 12) + 3], 0);
  const selected = await post('/candidates/apply', { ...apply, requestId: 'applyDesign',
    revisionId: changed.revisionId, variantId: candidateId, candidateId: designId });
  assert.equal(selected.statusCode, 201, selected.body);
  const reopened = BuiltScene.parse((await get('/scene')).json().scene);
  assert.deepEqual(reopened.variants.filter(v => v.assetId === 'left').map(v => v.id),
    ['left-1', candidateId, designId]);
  assert.deepEqual(reopened.layouts, moved.layouts);
  assert.deepEqual(reopened.hierarchy.elements.filter(e => e.id !== 'left'),
    moved.hierarchy.elements.filter(e => e.id !== 'left'));
  const generatedVariant = reopened.variants.at(-1)!;
  assert.notEqual(generatedVariant.sourceId, 'painting');
  const source = await pixels(generatedVariant.sourceId);
  assert.deepEqual(source.subarray(0, 8), (await pixels('painting')).subarray(0, 8));
  assert.deepEqual(source.subarray(4 * (89 * 320 + 14), 4 * (89 * 320 + 14) + 3),
    generated.subarray(4 * (5 * 44 + 12), 4 * (5 * 44 + 12) + 3));
  const returned = await edit('left', { type: 'SelectVariant', variantId: 'left-1' });
  assert.deepEqual(drawScene(returned).sprites, drawScene(moved).sprites);

  // Include both the candidate selection journal and a pending retry in
  // a full private-store recovery, using a fresh database connection.
  const pending = await flag('left')({ strategy: 'extract', workflow: 'latest' });
  assert.equal(pending.statusCode, 200, pending.body);
  const objects = new Map<string, Buffer>();
  const store: PrivateStore = {
    async put(key, file) { objects.set(key, await readFile(file)); },
    async get(key, file) { await writeFile(file, objects.get(key)!); },
  };
  const point = await backupPoint(dir, store);
  const destination = join(dir, 'restored');
  await mkdir(destination);
  await restorePoint(point, destination, store);
  const restored = openDatabase(join(destination, 'scenerra.sqlite'));
  try {
    // Replaying Apply must find the original receipt, including the mapped
    // initial pivot, even though the artist later selected different art.
    const replay = restored.write(tx => applyCandidate(tx, scope, apply));
    assert.deepEqual(replay.scene, changed);
    assert.deepEqual(replay.inverse?.edit, { type: 'SelectVariant', variantId: 'left-1' });
    const retryId = pending.json().id;
    restored.read(tx => {
      assert.deepEqual(openScene(tx, scope).scene, returned);
      const opening = chatHistory(tx, scope.projectId).entries.find(e => e.jobId === job.id);
      assert.deepEqual(opening?.message, { kind: 'action', action: {
        kind: 'refine', elementId: 'left', variantId: 'left-1', revisionId: manual.revisionId,
      } });
      assert.deepEqual(frozen(tx, scope.projectId, job.id).operation, details.operation);
      assert.equal(candidate(tx, scope, designId).artwork.prompt, prompt);
      const retry = getJob(tx, scope.projectId, retryId)!;
      assert.equal(retry.state, 'paused');
      const payload = RetryElement.parse(retry.payload);
      assert.equal(payload.strategy, 'extract');
      assert.equal(payload.workflow, 'latest');
      const saved = frozen(tx, scope.projectId, retryId);
      assert.equal(saved.parent.id, 'left-1');
      assert.deepEqual(saved.workflow, selectLayerWorkflow('extract'));
    });
    const files = artworkStore(restored, join(destination, 'art'));
    for (const fileId of ['painting', 'left-cutout', item.artwork.variant.maskId, generatedVariant.sourceId]) {
      const originalBytes = (await get('/files/' + fileId)).rawPayload;
      assert.deepEqual((await files.read(scope.projectId, fileId)).bytes, originalBytes);
    }
  } finally { restored.close(); }
});

function designPng() {
  return sharp(Buffer.from(`<svg width="288" height="512" xmlns="http://www.w3.org/2000/svg">
    <path fill="#cd9747" d="M55 24h176v76h24v38H32v-38h23zM94 139h100v330H94z"/>
  </svg>`)).png().toBuffer();
}



const white = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#fff' } }).png().toBuffer();

test('cancelled work does not publish and a late competing design never replaces selected art', async t => {
  const { mask, target, post, get, turn, first } = await fixture(t);
  const cancelled = (await post('/refinements', mask)).json();
  const matte = await white(44, 80);
  await turn(matte, async () => {
    await post('/jobs/' + cancelled.id + '/control', { kind: 'cancel' });
  });
  const stopped = (await get('/jobs/' + cancelled.id)).json();
  assert.equal(stopped.state, 'cancelled');
  assert.equal(stopped.result, null);
  const submit = async (requestId: string) => (await post('/refinements', { ...mask, requestId })).json();
  const a = await submit('first');
  const b = await submit('late');
  await turn(matte);
  const selection = async (id: string) => ({ ...target, requestId: randomUUID(),
    candidateId: (await get('/jobs/' + id)).json().result.variantId });
  const chosen = await selection(a.id);
  await turn(matte, async () => {
    assert.equal((await post('/candidates/apply', chosen)).statusCode, 201);
  });
  const late = await selection(b.id);
  const retained = (await get('/candidates/' + late.candidateId)).json();
  assert.equal(retained.superseded, true);
  assert.equal(retained.current, chosen.candidateId);
  assert.equal((await post('/candidates/apply', late)).statusCode, 409);
  assert.equal((await get('/scene')).json().scene.variants.length, first.variants.length + 1);
});

test('a child artwork lock set during generation blocks Apply', async t => {
  const { mask, target, post, get, turn } = await fixture(t);
  const job = (await post('/refinements', mask)).json();
  await turn(await white(44, 80), async () => {
    const response = await post('/scene/commands', { command: {
      commandId: 'lock', expectedRevision: target.revisionId, target: 'left-glow',
      edit: { type: 'SetLock', lock: 'artwork' },
    } });
    assert.equal(response.statusCode, 201);
  });
  const candidateId = (await get('/jobs/' + job.id)).json().result.variantId;
  const revisionId = (await get('/scene')).json().scene.revisionId;
  const apply = { ...target, requestId: 'accept', candidateId, revisionId };
  const lock = await post('/candidates/apply', apply);
  assert.equal(lock.statusCode, 409);
  assert.equal(lock.json().code, 'locked');
  assert.equal((await get('/candidates/' + candidateId)).json().current, target.variantId);
  const accepted = await post('/candidates/apply', { ...apply, confirmation: lock.json().confirmation });
  assert.equal(accepted.statusCode, 201, accepted.body);
  assert.equal(accepted.json().inverse.edit.variantId, 'left-1');
  assert.equal(BuiltScene.parse(accepted.json().scene).hierarchy.elements.find(e => e.id === 'left-glow')?.lock, 'artwork');
});

test('a selected candidate replays without classifying itself as superseded', async t => {
  const { mask, target, post, get, turn } = await fixture(t);
  const job = (await post('/refinements', mask)).json();
  await turn(await white(44, 80));
  const candidateId = (await get('/jobs/' + job.id)).json().result.variantId;
  const apply = { ...target, candidateId, requestId: 'selected' };
  const first = await post('/candidates/apply', apply);
  assert.equal(first.statusCode, 201, first.body);
  assert.deepEqual((await post('/candidates/apply', apply)).json(), first.json());
  assert.equal((await get('/candidates/' + candidateId)).json().superseded, false);
});

test('a missing saved extraction blocks until an explicit upgrade and a prop can also regenerate', async t => {
  const { flag, get, turn } = await fixture(t);
  const retry = flag('right');
  const old = (await retry()).json();
  const matte = await white(40, 80);
  const offline = await turn(matte);
  assert.equal(offline.uploads.length, 0);
  const blocked = (await get('/refinements/' + old.id)).json();
  assert.equal(blocked.workflow.version, 'unavailable');
  assert.equal(blocked.job.state, 'blocked');
  assert.match(blocked.warning, /workflow.*latest/);
  const upgrade = (await retry({ workflow: 'latest' })).json();
  await turn(matte);
  const updated = (await get('/refinements/' + upgrade.id)).json();
  assert.deepEqual(updated.workflow, selectLayerWorkflow('extract'));
  assert.equal(updated.job.result.elementId, 'right');
  const other = (await flag('left')({ strategy: 'regenerate' })).json();
  const png = await sharp(await designPng()).resize(256, 512, { fit: 'fill' }).png().toBuffer();
  await turn(png);
  const result = (await get('/refinements/' + other.id)).json();
  assert.equal(result.operation.kind, 'regenerate');
  assert.equal(result.job.result.elementId, 'left');
  assert.equal((await get('/scene')).json().scene.variants.length, 4);
});

test('retrying the frame rejects even one blocked opening pixel before publishing a candidate', async t => {
  const { flag, turn, get, first, post } = await fixture(t);
  const retry = flag('frame');
  const invalid = (await retry()).json();
  const matte = await white(216, 136);
  await turn(matte, undefined, result => {
    const index = 10 * 216 + 10;
    result.rgba[4 * index + 3] = 255;
    result.layer!.variant!.alpha[index] = 255;
  });
  const blocked = (await get('/jobs/' + invalid.id)).json();
  assert.equal(blocked.state, 'blocked');
  assert.equal(blocked.result, null);
  const details = (await get('/refinements/' + invalid.id)).json();
  assert.equal(details.blockedReason, 'rejected_output');
  assert.equal(details.canUpgrade, false);
  assert.doesNotMatch(details.warning, /upgrade|latest/);
  const valid = (await retry()).json();
  await turn(matte);
  const result = (await get('/jobs/' + valid.id)).json().result;
  assert.equal(result.elementId, 'frame');
  const applied = await post('/candidates/apply', { requestId: 'choose', elementId: 'frame',
    variantId: 'frame-1', revisionId: first.revisionId, candidateId: result.variantId });
  assert.equal(applied.statusCode, 201, applied.body);
  assert.deepEqual(applied.json().scene.grid, first.grid);
  assert.deepEqual(applied.json().scene.variants.at(-1).pivot, { x: 108, y: 68 });
});

test('plate retries preserve the recorded fill and support a new reference-guided background', async t => {
  const { db, artworkRoot, flag, get, first, post } = await fixture(t);
  const retry = flag('plate');
  for (const strategy of ['reconstruct', 'inpaint']) {
    const response = await retry({ strategy });
    assert.equal(response.statusCode, 200, response.body);
    const job = response.json();
    const { operation, workflow } = (await get('/refinements/' + job.id)).json();
    assert.deepEqual(workflow, strategy === 'reconstruct'
      ? { id: 'flux-plate', version: 'v1' } : selectLayerWorkflow('inpaint'));
    assert.equal(operation.prompt, 'Empty garden');
    assert.deepEqual(operation.regions, [{ x: 6, y: 84, width: 40, height: 80 }]);
    const dimensions = operation.dimensions;
    const original = await white(dimensions.width, dimensions.height);
    await runTurn(db, { async available() { return true; }, async run(input) {
      return { requestId: input.requestId, workflow, dimensions, rgba: new Uint8Array(4 * dimensions.width * dimensions.height).fill(255),
        provider: 'fixture', model: 'plate', layer: { operation, processing: 'plate', original, seed: 7, settings: {} } };
    } }, refinementHandler(db, artworkRoot));
    const result = (await get('/jobs/' + job.id)).json().result;
    assert.equal(result.elementId, 'plate');
    assert.deepEqual((await get('/scene')).json().scene, first);
    if (strategy === 'inpaint') {
      const applied = await post('/candidates/apply', { requestId: 'choose', elementId: 'plate',
        variantId: 'plate-1', revisionId: first.revisionId, candidateId: result.variantId });
      assert.equal(applied.statusCode, 201, applied.body);
      assert.deepEqual(applied.json().scene.layouts, first.layouts);
    }
  }
});


test('missing and corrupt sources fail without waiting indefinitely for the provider', async t => {
  const { db, artworkRoot, mask, post, turn, get, scope } = await fixture(t);
  const job = (await post('/refinements', mask)).json();
  const file = db.read(tx => tx.get('SELECT batch,slot FROM artwork_files WHERE project=? AND id=?',
    scope.projectId, 'painting'))!;
  const path = join(artworkRoot, String(file.batch), String(file.slot));
  const fs = await import('node:fs/promises');
  await fs.writeFile(path, 'bad pixels');
  for (let i = 0; i < 3; i++) {
    if (i === 1) await fs.unlink(path);
    const server = await turn(await white(44, 80));
    assert.equal(server.uploads.length, 0);
  }
  assert.equal((await get('/jobs/' + job.id)).json().state, 'failed');
});

test('review at the latest head preserves the parent, effects and manual pivot across repeated corrections', async t => {
  const { db, scope, mask, post, get, turn, flag } = await fixture(t, true);
  const edit = (target: string, edit: Edit) => db.write(tx => {
    const current = BuiltScene.parse(openScene(tx, scope).scene);
    return editScene(tx, scope, { target, edit, commandId: randomUUID(), expectedRevision: current.revisionId }).scene;
  });
  const job = (await post('/refinements', mask)).json();
  const matte = await white(44, 80);
  await turn(matte);
  const id = (await get('/jobs/' + job.id)).json().result.variantId;
  edit('pair', { type: 'MoveElement', position: { x: 14, y: 7 } });
  edit('left-glow', { type: 'AdjustEffect', opacity: .23, tint: '#aaccee' });
  edit('left-shadow', { type: 'MoveElement', position: { x: 4, y: 2 } });
  edit('left', { type: 'SetPivot', variantId: 'left-1', pivot: { x: 13, y: 60 } });
  edit('pair', { type: 'ReorderElement', siblings: ['frame', 'pair', 'reels', 'plate'] });
  edit('right', { type: 'SetLock', lock: 'all' });
  edit('left', { type: 'SetLock', lock: 'artwork' });
  edit('left', { type: 'SetLock', lock: null });
  const latest = edit('left', { type: 'SetLock', lock: 'layout' });
  const review = (await get('/candidates/' + id)).json();
  assert.deepEqual(review.pivot, { x: 17, y: 60 });
  assert.equal(review.currentRevision, latest.revisionId);
  const select = { requestId: 'one', elementId: 'left', revisionId: latest.revisionId,
    variantId: 'left-1', candidateId: id };
  const response = await post('/candidates/apply', select);
  assert.equal(response.statusCode, 201, response.body);
  const corrected = BuiltScene.parse(response.json().scene);
  assert.deepEqual(corrected.layouts, latest.layouts);
  assert.deepEqual(corrected.hierarchy.roots, latest.hierarchy.roots);
  const prior = corrected.variants.at(-1)!;
  const second = await post('/refinements', { ...mask, requestId: 'again', maskId: prior.maskId,
    payload: { ...mask.payload, revisionId: corrected.revisionId, variantId: id } });
  assert.equal(second.statusCode, 201, second.body);
  await turn(matte);
  const next = (await get('/jobs/' + second.json().id)).json().result.variantId;
  const chosen = await post('/candidates/apply', { ...select, requestId: 'two',
    revisionId: corrected.revisionId, variantId: id, candidateId: next });
  assert.equal(chosen.statusCode, 201, chosen.body);
  const after = BuiltScene.parse(chosen.json().scene);
  const art = (s: BuiltScene) => drawScene(s).sprites.find(sprite => sprite.elementId === 'left-art')!;
  assert.deepEqual(art(after).transform, art(corrected).transform);
  assert.deepEqual(transformPoint(art(after).transform, { x: 17, y: 60 }),
    transformPoint(art(latest).transform, { x: 13, y: 60 }));
  const undo = await post('/scene/commands', { command: { ...chosen.json().inverse,
    commandId: 'undo', expectedRevision: after.revisionId } });
  assert.equal(undo.statusCode, 201);
  assert.equal(art(undo.json().scene).imageId, id);
  const retry = await flag('left', corrected.revisionId)();
  assert.equal(retry.statusCode, 200, retry.body);
  await turn(matte);
  assert.equal((await get('/jobs/' + retry.json().id)).json().state, 'completed');
});

test('losing a source after dispatch blocks the job without crashing the worker', async t => {
  const { db, artworkRoot, mask, post, turn, get, scope } = await fixture(t);
  const job = (await post('/refinements', mask)).json();
  await turn(await white(44, 80), async () => {
    const row = db.read(tx => tx.get('SELECT batch,slot FROM artwork_files WHERE project=? AND id=?',
      scope.projectId, 'painting'))!;
    await (await import('node:fs/promises')).unlink(join(artworkRoot, String(row.batch), String(row.slot)));
  });
  const details = (await get('/refinements/' + job.id)).json();
  assert.equal(details.job.state, 'blocked');
  assert.equal(details.blockedReason, 'invalid_artwork');
});

test('missing dependencies on the latest workflow do not suggest an upgrade', async t => {
  const { mask, post, get, db, artworkRoot } = await fixture(t);
  const job = (await post('/refinements', mask)).json();
  await runTurn(db, {
    async available() { return false; },
    async probe() { return 'missing_dependency'; },
    async run() { throw new Error('Unexpected dispatch'); },
  }, refinementHandler(db, artworkRoot));
  const details = (await get('/refinements/' + job.id)).json();
  assert.equal(details.job.state, 'blocked');
  assert.equal(details.blockedReason, 'missing_dependency');
  assert.equal(details.canUpgrade, false);
  assert.doesNotMatch(details.warning, /upgrade|latest/);
});

test('retry targets the art seen at submission, using the original report inputs', async t => {
  const { flag, mask, turn, get, post, target } = await fixture(t);
  const retry = flag('left');
  const change = (await post('/refinements', mask)).json();
  await turn(await white(44, 80));
  const candidateId = (await get('/jobs/' + change.id)).json().result.variantId;
  const applied = await post('/candidates/apply', { ...target, candidateId, requestId: 'choose' });
  assert.equal(applied.statusCode, 201);
  const job = (await retry()).json();
  await turn(await white(40, 80));
  const details = (await get('/refinements/' + job.id)).json();
  assert.equal(details.operation.region.width, 40);
  const replacement = details.job.result.variantId;
  const item = (await get('/candidates/' + replacement)).json();
  assert.equal(item.superseded, false);
  assert.equal(item.variantId, candidateId);
  const chosen = await post('/candidates/apply', { requestId: 'accept', elementId: 'left',
    candidateId: replacement, revisionId: item.currentRevision, variantId: item.current });
  assert.equal(chosen.statusCode, 201, chosen.body);
});
