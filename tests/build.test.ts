import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import sharp from 'sharp';
import { artworkStore, getArtwork } from '../libs/artwork/index.ts';
import { FrozenApproval, JobResult, OperationResult, type ImageOperations, type OperationInput, type Region } from '../libs/contracts/index.ts';
import { buildHandler, buildResolver, renderBuild } from '../apps/worker/build.ts';
import { refinementHandler, refinementResolver } from '../apps/worker/refinements.ts';
import { RecoveryError, validateResult } from '../apps/hosted/links.ts';
import { backupPoint, restorePoint, type PrivateStore } from '../apps/hosted/recovery.ts';
import { runTurn, type Handler } from '../apps/worker/runner.ts';
import { prepareLayer } from '../libs/provider/layers.ts';
import { claimNext, controlJob, getJob, reserveNext, runningClaim, settle } from '../libs/queue/index.ts';
import { editScene, openScene } from '../libs/revisions/index.ts';
import 'tsx/esm';
import { changeJob, publishResult, replay, reportIssue, submitJob, snapshot } from '../libs/jobs/index.ts';
import { applyCandidate, freezeRetry, frozen, requestRefinement } from '../libs/refinements/index.ts';
import { concepts, confirm, currentApproval, editPlan, publishDirection, reservedApproval } from '../libs/concepts/index.ts';
import { appMigrations } from '../libs/migrations/index.ts';
import { openDatabase } from '../libs/persistence/src/index.ts';
import { createProject, insertAccount } from '../libs/projects/index.ts';
import { approval } from '../libs/testing/scenes.ts';
import { clearSampleOpening } from './live-provider.ts';

const source = { width: 320, height: 192 };
const full = { ...source, x: 0, y: 0 };
const conceptId = 'painting';
const artDirection = 'A glazed ceramic courtyard with soft lavender shadows and copper trim.';
const plate = Buffer.alloc(320 * 192 * 4);
for (let i = 0; i < plate.length; i += 4) plate.set([30, 60, 90, 255], i);
const concept = Buffer.from(plate);
for (let y = 22; y < 158; y++) {
  for (let x = 52; x < 268; x++) {
    if (x < 60 || y < 30 || x >= 260 || y >= 150) concept.set([202, 157, 78, 255], (y * 320 + x) * 4);
  }
}
for (const x of [6, 274]) {
  for (let y = 10; y < 70; y++) {
    for (let dx = 10; dx < 30; dx++) concept.set([200, 100, 50, 255], ((84 + y) * 320 + x + dx) * 4);
  }
}
const painting = await sharp(concept, { raw: { ...source, channels: 4 } }).png().toBuffer();

async function fixture(t: TestContext, change?: (plan: typeof approval) => void, artwork = painting) {
  const directory = await mkdtemp(join(tmpdir(), 'build-'));
  const root = join(directory, 'art');
  const path = join(directory, 'scenerra.sqlite');
  const db = openDatabase(path);
  db.migrate(appMigrations);
  t.after(async () => { db.close(); await rm(directory, { recursive: true, force: true }); });
  const store = artworkStore(db, root);
  const ownerId = db.write(tx => insertAccount(tx, 'ada', 'fixture'));
  const { project: { projectId, sceneId } } = db.write(tx =>
    createProject(tx, ownerId, { requestId: 'new', name: 'Garden' }));
  const scope = { ownerId, projectId };
  const plan = structuredClone({ ...approval, projectId, sceneId, source });
  for (const e of plan.elements) if (e.kind === 'background') e.region = full;
  plan.elements.push({ id: 'pair', name: 'Pair', kind: 'group', children: ['right', 'left'] });
  plan.roots = ['pair', 'frame', 'reels', 'plate'];
  change?.(plan);
  const payload = FrozenApproval.parse({ kind: 'build', approval: plan, references: [] });
  const stage = await store.stagePublication(projectId, {
    variant: { id: conceptId, sourceId: conceptId, assetId: 'concept', crop: { source, region: full, output: source },
      pivot: { x: 160, y: 96 } },
    workflow: { id: 'garden', version: 'v1' }, prompt: artDirection, model: 'fixture', provider: 'synthetic',
    settings: {}, derivatives: [], references: [],
  }, [{ id: conceptId, bytes: artwork }]);
  assert.throws(() => db.read(tx => getArtwork(tx, projectId, conceptId)));
  const { id } = db.write(tx => {
    stage(tx);
    return submitJob(tx, projectId, 'build', payload);
  });
  const state = () => db.read(tx => snapshot(tx, projectId));
  return { db, store, root, directory, scope, payload, id, state, path };
}

test('previews are valid before there is a revision, with a separately committed frozen concept', async t => {
  assert.ok(JobResult.safeParse({ kind: 'buildPreview', previews: ['plate'] }).success);
  const { state } = await fixture(t);
  assert.equal(state().jobs[0]!.result, null);
});

type Fixture = Awaited<ReturnType<typeof fixture>>;
async function recovered(f: Fixture) {
  const objects = new Map<string, Buffer>();
  const files: PrivateStore = {
    async put(key, file) { objects.set(key, await readFile(file)); },
    async get(key, file) { await writeFile(file, objects.get(key)!); },
  };
  const point = await backupPoint(f.directory, files);
  const restored = join(f.directory, 'restored');
  await mkdir(restored);
  await restorePoint(point, restored, files);
  return { root: join(restored, 'art'), db: openDatabase(join(restored, 'scenerra.sqlite')) };
}

function worker(f: Fixture, guardOverride?: Parameters<typeof buildHandler>[2],
  sample?: (rgba: Buffer, width: number, input: OperationInput) => void) {
  const { db, root, scope, payload, id } = f;
  let current = payload;
  const guard: Parameters<typeof buildHandler>[2] = guardOverride ?? ((tx, job) =>
    job.claim && runningClaim(tx, job.claim)?.id === id ? current : undefined);
  const resolve = buildResolver(db, root, guard);
  const resolveRetry = refinementResolver(db, root);
  const calls: OperationInput[] = [];
  const plateOpenings: unknown[] = [];
  const provider: ImageOperations = {
    async available() { return true; },
    async run(input, signal) {
      calls.push(input);
      const job = db.read(tx => runningClaim(tx, input.requestId))!;
      const resolver = job.id === id ? resolve : resolveRetry;
      let opening: Region | undefined;
      const layer = await prepareLayer(input, 'fixture', async (op, abort) => {
        const resolved = await resolver(job, op, abort);
        if (op.kind === 'inpaint') plateOpenings.push(resolved.opening);
        else opening = resolved.opening;
        return resolved;
      }, signal);
      const { width, height } = layer.size;
      const raw = { width, height, channels: 4 as const };
      const decoded = Buffer.alloc(width * height * 4);
      if (input.operation.kind === 'inpaint') decoded.set(plate);
      else if ('region' in input.operation && input.operation.region.width === 216) decoded.fill(255);
      else {
        for (let y = height / 8; y < height * 7 / 8; y++) {
          for (let x = width / 4; x < width * 3 / 4; x++) {
            decoded.set(input.operation.kind === 'extract' ? [255, 255, 255, 255] : [200, 100, 50, 255],
              (y * width + x) * 4);
          }
        }
      }
      if (input.workflow.id === 'flux-artwork' && opening && input.operation.kind === 'regenerate') {
        clearSampleOpening(decoded, layer.size, input.operation.region, opening);
      }
      sample?.(decoded, width, input);
      const original = await sharp(decoded, { raw }).png().toBuffer();
      const { result, provenance, variant } = await layer.finish(decoded);
      const { operation, processing, seed, settings } = provenance;
      return OperationResult.parse({ ...result, layer: { operation, processing, original, variant, seed, settings,
        ...('crop' in provenance ? { opening: provenance.opening, lighting: provenance.lighting,
          lightingClearance: provenance.lightingClearance } : {}) } });
    },
  };
  const handler = buildHandler(db, root, guard);
  const read = () => db.read(tx => getJob(tx, scope.projectId, id))!;
  const scene = () => db.read(tx => openScene(tx, scope).scene);
  const turn = (active: Handler = handler) => runTurn(db, provider, active);
  async function until(done: () => boolean, active = handler) {
    for (let i = 0; i < 24 && !done(); i++) assert.ok(await turn(active), read().state);
    assert.ok(done());
  }
  return { calls, plateOpenings, provider, handler, guard, turn, until, read, scene,
    supersede() { current = structuredClone(payload); current.approval.planRevision++; } };
}

test('registered assembly publishes grouped artwork and exact reels before review', async t => {
  const f = await fixture(t);
  const w = worker(f);
  await w.until(() => w.calls.length === 3);
  assert.equal(w.scene().state, 'unbuilt');
  assert.equal(w.calls[0]!.workflow.id, 'flux-plate');
  const result = f.state().jobs[0]!.result;
  assert.ok(result?.kind === 'buildPreview');
  assert.equal(result.previews.length, 3);
  await w.turn();
  const scene = w.scene();
  assert.ok(scene.state === 'built');
  assert.equal(w.read().state, 'queued');
  assert.deepEqual(scene.hierarchy.roots, f.payload.approval.roots);
  assert.deepEqual(scene.hierarchy.elements.find(e => e.id === 'pair'), f.payload.approval.elements.at(-1));
  assert.deepEqual(scene.hierarchy.elements.find(e => e.kind === 'reels'),
    { id: 'reels', kind: 'reels', name: 'Runtime reels' });
  assert.equal(new Set(scene.variants.map(v => v.id)).size, 4);
  const pixels = await renderBuild(f.store, scene);
  const pixel = (x: number, y: number) => Array.from(pixels.rgba.subarray((y * 320 + x) * 4, (y * 320 + x + 1) * 4));
  assert.deepEqual(pixel(10, 10), [30, 60, 90, 255]);
  assert.deepEqual(pixel(26, 110), [200, 100, 50, 255]);
  assert.deepEqual(pixel(294, 110), [200, 100, 50, 255]);
  assert.deepEqual(pixel(80, 50), [255, 172, 60, 255]);
  assert.deepEqual(pixel(53, 25), [202, 157, 78, 255]);
  for (const prop of scene.hierarchy.elements.filter(e => e.kind === 'prop')) {
    assert.deepEqual(prop.children.map((id): string | undefined => scene.hierarchy.elements.find(e => e.id === id)?.kind),
      ['artwork', 'glow', 'shadow']);
    const record = f.db.read(tx => getArtwork(tx, f.scope.projectId, prop.variantId));
    assert.ok(record.settings.lighting && record.settings.operation && record.variant.effects);
    assert.equal((await f.store.read(f.scope.projectId, record.variant.maskId!)).width, 40);
  }
  f.db.write(tx => editScene(tx, f.scope, { commandId: 'move', target: 'left', expectedRevision: scene.revisionId,
    edit: { type: 'MoveElement', position: { x: 123, y: 100 } } }));
  await w.until(() => w.read().state === 'completed');
  const edited = w.scene();
  assert.ok(edited.state === 'built');
  assert.equal(edited.layouts.landscape.placements.left!.position.x, 123);
  const messages = f.state().chat.entries.map(e => e.message);
  assert.equal(messages.at(-1)?.kind, 'summary');
  const issues = messages.filter(m => m.kind === 'issue');
  assert.ok(!issues.some(i => i.elementId === 'frame' || i.text.includes('smooth')));
  assert.equal(new Set(issues.map(i => i.issueId)).size, issues.length);
  assert.deepEqual(issues.filter(i => i.text.includes('Visible difference')).map(i => i.region), [
    { x: 14, y: 92, width: 24, height: 64 }, { x: 282, y: 92, width: 24, height: 64 },
  ]);
  const proof = process.env.SCENERRA_BUILD_PROOF;
  if (proof) {
    await writeFile(join(proof, 'concept.png'), painting);
    await sharp(pixels.rgba, { raw: { ...source, channels: 4 } }).png().toFile(join(proof, 'build.png'));
    const moved = await renderBuild(f.store, edited);
    await sharp(moved.rgba, { raw: { ...source, channels: 4 } }).png().toFile(join(proof, 'edited.png'));
    await writeFile(join(proof, 'review.json'), JSON.stringify({ scene, messages }, null, 2));
  }
});

// Replay saved v1 jobs so newer provider-side repairs cannot erase the
// original defects before they reach the build and retry checks.
async function resumeOriginalBuild(w: ReturnType<typeof worker>) {
  const workflows = {
    inpaint: { id: 'flux-empty', version: 'v1' }, extract: { id: 'biref-cut', version: 'v1' },
    regenerate: { id: 'flux-variant', version: 'v1' },
  };
  await w.turn({ ...w.handler, input: () => ({ local: async () => ({ kind: 'advance', progress: 0.01,
    checkpoint: { workflows, issues: [], previews: [], repairs: [] } }) }) });
}

test('texture repairs flag all recorded removal regions on build and retry even after the seams disappear', async t => {
  const f = await fixture(t);
  const w = worker(f);
  damage(w, result => {
    const layer = result.layer!;
    if (layer.operation.kind !== 'inpaint') return;
    layer.processing = 'plate-v4';
    layer.settings = { ...layer.settings, repairedRegions: [0, 2] };
  });
  await w.until(() => w.read().state === 'completed');
  const op = w.calls[0]!.operation;
  assert.ok(op.kind === 'inpaint');
  function reports(id: string) {
    return f.state().chat.entries.filter(e => e.jobId === id).map(e => e.message)
      .filter(m => m.kind === 'issue').filter(m => m.elementId === 'plate' && /texture/i.test(m.text));
  }
  const first = reports(f.id);
  assert.deepEqual(first.map(m => m.region), [op.regions[0], op.regions[2]]);
  const id = f.db.write(tx => {
    const retry = { kind: 'retryElement', elementId: 'plate', issueId: first[0]!.issueId } as const;
    const job = changeJob(tx, f.scope.projectId, f.id, { ...retry, requestId: 'repair' });
    freezeRetry(tx, f.scope, job.id, { ...retry, jobId: f.id });
    return job.id;
  });
  await w.turn(refinementHandler(f.db, f.root));
  assert.deepEqual(reports(id).map(m => m.region), [op.regions[0], op.regions[2]]);
  assert.equal(w.calls.length, 5);
});

test('masked builds report texture fallback even when it removes every trace of the gray panel', async t => {
  const f = await fixture(t);
  const w = worker(f, undefined, (rgba, width) => {
    if (width === source.width) rgba.fill(Buffer.from([128, 128, 128, 255]));
  });
  await w.until(() => w.read().state === 'completed');
  assert.deepEqual(w.calls[0]!.workflow, { id: 'flux-plate', version: 'v6' });
  const operation = w.calls[0]!.operation;
  assert.ok(operation.kind === 'inpaint');
  const issues = f.state().chat.entries.map(e => e.message).filter(m => m.kind === 'issue');
  const flags = issues.filter(i => i.elementId === 'plate' && /texture/i.test(i.text));
  assert.deepEqual(flags.map(i => i.region), operation.regions);
  const next = f.db.write(tx => {
    const action = { kind: 'retryElement', elementId: 'plate', issueId: flags[0]!.issueId, strategy: 'inpaint' } as const;
    const job = changeJob(tx, f.scope.projectId, f.id, { ...action, requestId: 'independent' });
    freezeRetry(tx, f.scope, job.id, { ...action, jobId: f.id });
    return frozen(tx, f.scope.projectId, job.id);
  });
  assert.deepEqual(next.workflow, { id: 'flux-empty', version: 'v2' });
  assert.deepEqual(next.operation, operation);
  assert.equal(w.calls.length, 4);
});

test('uncertain and repaired local fills prompt separate inspections on build and retry', async t => {
  const f = await fixture(t);
  const w = worker(f, undefined, (rgba, width) => {
    if (width !== source.width) return;
    // Grainy gray on the left. A 40-level red shift on the right
    // triggers repair alone, below the 48-level uncertainty threshold.
    for (let y = 84; y < 164; y++) {
      for (let x = 6; x < 46; x++) {
        const i = (y * width + x) * 4;
        rgba.fill((x + y) % 2 ? 125 : 131, i, i + 3);
        rgba[i + 268 * 4] = 70;
      }
    }
  });
  await w.until(() => w.read().state === 'completed');
  const op = w.calls[0]!.operation;
  assert.ok(op.kind === 'inpaint');
  function reports(id: string, pattern: RegExp) {
    return f.state().chat.entries.filter(e => e.jobId === id).map(e => e.message)
      .filter(m => m.kind === 'issue').filter(m => m.elementId === 'plate' && pattern.test(m.text));
  }
  const warnings = reports(f.id, /texture and color/);
  assert.deepEqual(warnings.map(w => w.region), [op.regions[1]]);
  assert.deepEqual(reports(f.id, /repaired background texture/).map(w => w.region), [op.regions[2]]);
  const id = f.db.write(tx => {
    const retry = { kind: 'retryElement', elementId: 'plate', issueId: warnings[0]!.issueId } as const;
    const job = changeJob(tx, f.scope.projectId, f.id, { ...retry, requestId: 'uncertain' });
    freezeRetry(tx, f.scope, job.id, { ...retry, jobId: f.id });
    return job.id;
  });
  await w.turn(refinementHandler(f.db, f.root));
  assert.deepEqual(reports(id, /texture and color/).map(w => w.region), [op.regions[1]]);
  assert.deepEqual(reports(id, /repaired background texture/).map(w => w.region), [op.regions[2]]);
  assert.equal(w.calls.length, 5);
  assert.deepEqual(w.calls[4]!.workflow, { id: 'flux-plate', version: 'v6' });
  assert.deepEqual(w.plateOpenings, [approval.grid.opening, approval.grid.opening]);
});

test('Local fill retry ignores a mismatched or malformed initialization approval', async t => {
  const f = await fixture(t);
  const w = worker(f);
  await w.until(() => w.read().state === 'completed');
  const issue = f.state().chat.entries.map(e => e.message).find(m => m.kind === 'issue' && m.elementId === 'plate');
  assert.ok(issue?.kind === 'issue');
  const job = f.db.write(tx => {
    const retry = { kind: 'retryElement', elementId: 'plate', issueId: issue.issueId } as const;
    const next = changeJob(tx, f.scope.projectId, f.id, { ...retry, requestId: 'retry-opening' });
    freezeRetry(tx, f.scope, next.id, { ...retry, jobId: f.id });
    return claimNext(tx, Date.now())!;
  });
  const { operation } = f.db.read(tx => frozen(tx, job.projectId, job.id));
  assert.ok(operation.kind === 'inpaint');
  const resolve = refinementResolver(f.db, f.root);
  const signal = new AbortController().signal;
  const plan = f.payload.approval;
  assert.deepEqual((await resolve(job, operation, signal)).opening, plan.grid.opening);
  const shifted = structuredClone(plan);
  const prop = shifted.elements.find(e => e.kind === 'prop');
  assert.ok(prop?.kind === 'prop');
  prop.region.x++;
  for (const bad of [{ ...plan, conceptId: 'different' }, shifted, { ...plan, grid: {} }]) {
    f.db.write(tx => tx.run(`UPDATE scene_receipts SET request=json_set(request,'$.approval',json(?))
      WHERE seq=(SELECT MIN(seq) FROM scene_receipts WHERE scene=?)`, JSON.stringify(bad), plan.sceneId));
    const input = await resolve(job, operation, signal);
    assert.equal(input.opening, undefined);
    assert.ok(Buffer.from(input.source).equals(concept));
  }
});

test('a painted symbol keeps the opening masked and prompts a specific inspection', async t => {
  const painted = Buffer.from(concept);
  for (let y = 65; y < 98; y++) painted.fill(Buffer.from([200, 55, 70, 255]), (y * 320 + 143) * 4, (y * 320 + 177) * 4);
  const f = await fixture(t, undefined, await sharp(painted, { raw: { ...source, channels: 4 } }).png().toBuffer());
  const w = worker(f);
  await w.until(() => w.read().state === 'completed');
  const issues = f.state().chat.entries.map(e => e.message).filter(m => m.kind === 'issue');
  assert.ok(issues.some(m => m.elementId === 'plate' && /entire reel opening was filled/i.test(m.text)));
});

test('partial rail restoration prompts inspection on the build and its retry without automatic regeneration', async t => {
  const wide = Buffer.from(concept);
  const region = { x: 42, y: 22, width: 236, height: 136 };
  for (let y = 22; y < 158; y++) {
    for (const x of [42, 268]) wide.fill(Buffer.from([202, 157, 78, 255]), (y * 320 + x) * 4, (y * 320 + x + 10) * 4);
  }
  const f = await fixture(t, plan => {
    for (const e of plan.elements) if (e.kind === 'frame') e.region = region;
  }, await sharp(wide, { raw: { ...source, channels: 4 } }).png().toBuffer());
  const w = worker(f, undefined, (rgba, width) => {
    if (width !== region.width) return;
    rgba.fill(0);
    for (const y of [1, 2]) rgba.fill(255, (y * width + 96) * 4, (y * width + 123) * 4);
  });
  await w.until(() => w.calls.length === 2);
  // A general caution cannot attribute every visible change in the crop
  // to a missing rail, including changes to transparent scenery.
  const checkpoint = w.read().checkpoint as { issues: { text: string; origin: string }[] };
  assert.equal(checkpoint.issues.find(i => /restored/i.test(i.text))?.origin, 'layer');
  await w.until(() => w.read().state === 'completed');
  assert.equal(w.calls.length, 4);
  assert.equal(w.read().retries, 0);
  function retry(jobId: string, strategy?: 'regenerate') {
    const issues = f.state().chat.entries.filter(e => e.jobId === jobId).map(e => e.message)
      .filter(m => m.kind === 'issue').filter(m => m.elementId === 'frame' && /restored/i.test(m.text));
    assert.equal(issues.length, 1);
    assert.match(issues[0]!.text, /Regenerate frame/);
    assert.deepEqual(issues[0]!.region, region);
    const action = { kind: 'retryElement', elementId: 'frame', issueId: issues[0]!.issueId, ...(strategy && { strategy }) } as const;
    return f.db.write(tx => {
      const job = changeJob(tx, f.scope.projectId, jobId, { ...action, requestId: 'again-' + jobId });
      freezeRetry(tx, f.scope, job.id, { ...action, jobId });
      return job.id;
    });
  }
  const candidate = retry(f.id);
  await w.turn(refinementHandler(f.db, f.root));
  assert.equal(w.calls.length, 5);
  assert.equal(f.state().jobs.find(j => j.id === candidate)?.result?.kind, 'candidate');
  const repair = retry(candidate, 'regenerate');
  assert.deepEqual(f.db.read(tx => frozen(tx, f.scope.projectId, repair)).workflow, { id: 'flux-variant', version: 'v1' });
});

test('two missing rails leave a background change through an intact side on the plate', async t => {
  const f = await fixture(t);
  const w = worker(f, undefined, (rgba, width) => {
    if (width === 216) {
      for (const y of [0, 128]) rgba.fill(0, 4 * width * y, 4 * width * (y + 8));
      for (let y = 50; y < 56; y++) rgba.fill(0, 4 * width * y, 4 * (width * y + 4));
    }
    if (width === 320) for (let y = 72; y < 78; y++) rgba.fill(255, 4 * (width * y + 52), 4 * (width * y + 56));
  });
  await resumeOriginalBuild(w);
  await w.until(() => w.read().state === 'completed');
  const issues = f.state().chat.entries.map(e => e.message).filter(m => m.kind === 'issue');
  const notch = issues.find(i => i.region?.x === 52 && i.region.y === 72);
  assert.equal(notch?.elementId, 'plate');
  assert.deepEqual(issues.filter(i => i.elementId === 'frame' && /rail/i.test(i.text)).map(i => i.region), [
    { x: 60, y: 22, width: 200, height: 8 }, { x: 60, y: 150, width: 200, height: 8 },
  ]);
});

for (const patterned of [false, true]) {
  test('missing frame rails remain retriable over ' + (patterned ? 'a smooth patch' : 'a clean plate'), async t => {
    const f = await fixture(t);
    const w = worker(f, undefined, (rgba, width) => {
      if (width === 512) {
        // The generated source has no rail contrast. Only the frozen
        // concept still shows the rails when this candidate is re-extracted.
        for (let i = 0; i < rgba.length; i += 4) rgba.set([30, 60, 90, i < width * 32 ? 255 : 0], i);
      }
      if (width === 216) {
        // Segmentation kept only a short upper fragment and two corners.
        rgba.fill(0);
        for (let y = 0; y < 8; y++) {
          for (const x of [0, 96, 104, 112, 208]) rgba.fill(255, 4 * (y * width + x), 4 * (y * width + x + 8));
        }
      }
      if (patterned && width === source.width) {
        for (let y = 0; y < source.height; y++) {
          for (let x = 0; x < width; x++) {
            const patch = x >= 79 && x < 238 && y >= 25 && y < 162;
            const light = patch ? Math.max(0, 84 - Math.abs(x - 128) * 3) : 0;
            const tone = patch ? 0 : (x + 3 * y) % 11 < 5 ? 31 : 60;
            rgba.set([28 + light, 76 + tone, 67 + tone, 255], (y * width + x) * 4);
          }
        }
      }
    });
    await resumeOriginalBuild(w);
    await w.until(() => w.read().state === 'completed');
    assert.equal(w.calls.length, 4);
    assert.equal(w.read().retries, 0);
    const scene = w.scene();
    assert.ok(scene.state === 'built');
    const issues = f.state().chat.entries.map(e => e.message).filter(m => m.kind === 'issue');
    const rail = issues.find(i => i.elementId === 'frame' && /rail/i.test(i.text));
    assert.ok(rail?.issueId && /retry/i.test(rail.text));
    const patch = issues.find(i => i.elementId === 'plate' && /smooth/i.test(i.text));
    assert.equal(Boolean(patch), patterned);
    assert.ok(issues.some(i => i.elementId === 'plate' && i.text.includes('newly generated')));
    if (!patterned) {
      const difference = issues.find(i => i.text.includes('Visible difference') && i.region?.x === 52);
      assert.equal(difference?.elementId, 'frame');
    } else {
      assert.ok(patch?.region && patch.region.x > 70 && patch.region.y < 35);
      const proof = process.env.SCENERRA_BUILD_PROOF;
      if (proof) {
        const pixels = await renderBuild(f.store, scene);
        await sharp(pixels.rgba, { raw: { ...source, channels: 4 } }).png().toFile(join(proof, 'fragment.png'));
        for (const id of ['frame', 'plate']) {
          const variant = scene.variants.find(v => v.assetId === id)!;
          await writeFile(join(proof, id + '.png'), (await f.store.read(scene.projectId, variant.id)).bytes);
        }
        const rails = issues.filter(i => i.elementId === 'frame' && /rail/i.test(i.text));
        await writeFile(join(proof, 'warnings.json'), JSON.stringify({ rails, patch, retries: w.read().retries }, null, 2));
      }
    }
    const handler = refinementHandler(f.db, f.root);
    async function repeat(jobId: string, { elementId, issueId }: typeof issues[number],
      strategy?: 'regenerate' | 'extract', workflow?: 'latest') {
      const retry = { kind: 'retryElement', elementId, issueId,
        ...(strategy && { strategy }), ...(workflow && { workflow }) } as const;
      const id = f.db.write(tx => {
        const job = changeJob(tx, f.scope.projectId, jobId, { ...retry, requestId: 'repeat-' + elementId + w.calls.length });
        freezeRetry(tx, f.scope, job.id, { ...retry, jobId });
        return job.id;
      });
      const spec = f.db.read(tx => frozen(tx, f.scope.projectId, id));
      assert.ok(await w.turn(handler));
      const job = f.state().jobs.find(j => j.id === id)!;
      assert.equal(job.state, 'completed');
      assert.ok(job.result?.kind === 'candidate');
      const report = f.state().chat.entries.find(e => e.jobId === id && e.message.kind === 'issue')?.message;
      assert.ok(report?.kind === 'issue' && report.issueId !== issueId);
      assert.equal(report.elementId, elementId);
      assert.deepEqual(w.scene(), scene);
      const { variantId } = job.result;
      return { id, spec, report, artwork: f.db.read(tx => getArtwork(tx, f.scope.projectId, variantId)) };
    }
    if (patch) {
      const background = await repeat(f.id, patch);
      assert.deepEqual(background.spec.operation, w.calls[0]!.operation);
      assert.match(background.report.text, /smooth/i);
      assert.deepEqual(background.report.region, patch.region);
    }
    const next = await repeat(f.id, rail, patterned ? 'regenerate' : undefined);
    assert.deepEqual(next.spec.prior, scene.variants.find(v => v.assetId === 'frame'));
    assert.match(next.report.text, /rail/i);
    assert.deepEqual(next.artwork.variant.crop, next.spec.prior!.crop);
    assert.deepEqual(next.artwork.variant.pivot, { x: 108, y: 68 });
    assert.deepEqual(next.artwork.settings.opening, scene.grid.opening);
    if (patterned) {
      const op = next.spec.operation;
      assert.ok(op.kind === 'regenerate' && op.sourceId === conceptId);
      assert.match(op.prompt, /frame.*rail.*opening/i);
      assert.deepEqual(next.spec.workflow, { id: 'flux-variant', version: 'v1' });
      assert.notEqual(next.artwork.variant.sourceId, conceptId);
      const again = await repeat(next.id, next.report);
      assert.deepEqual(again.spec.workflow, next.spec.workflow);
      assert.deepEqual(again.spec.operation, op);
      const upgrade = await repeat(again.id, again.report, 'regenerate', 'latest');
      assert.deepEqual(upgrade.spec.workflow, { id: 'flux-variant', version: 'v2' });
      const replayed = await repeat(upgrade.id, upgrade.report, 'regenerate');
      assert.deepEqual(replayed.spec.workflow, upgrade.spec.workflow);
      assert.deepEqual(replayed.spec.operation, op);
      const extracted = await repeat(next.id, next.report, 'extract');
      assert.match(extracted.report.text, /rail/i);
      assert.deepEqual(extracted.spec.prior, next.artwork.variant);
    } else {
      assert.deepEqual(next.spec.operation, w.calls[1]!.operation);
      assert.deepEqual(next.spec.workflow, w.calls[1]!.workflow);
    }
  });
}

function damage(w: ReturnType<typeof worker>, transform: (r: OperationResult) => void) {
  const run = w.provider.run;
  w.provider.run = async (input, signal) => {
    const result = await run(input, signal);
    transform(result);
    return result;
  };
}

test('missing masks retry immediately and never substitute the concept', async t => {
  const f = await fixture(t);
  const w = worker(f);
  damage(w, r => { if (r.layer?.variant?.effects) delete r.layer.variant; });
  await w.until(() => w.read().state === 'blocked');
  assert.equal(w.read().retries, 2);
  assert.equal(w.calls.length, 5);
  assert.equal(w.scene().state, 'unbuilt');
  const result = f.state().jobs[0]!.result;
  assert.ok(result?.kind === 'buildPreview' && result.previews.length === 2);
  assert.deepEqual((await f.store.read(f.scope.projectId, conceptId)).bytes, painting);
  assert.match(JSON.stringify(f.state().chat), /confirm/i);
});

for (const action of ['cancel', 'supersede', 'rollback']) {
  test(action + ' at first publication exposes neither the last preview nor a revision', async t => {
    const f = await fixture(t);
    const w = worker(f);
    await w.until(() => w.calls.length === 3);
    const turn = w.turn({
      ...w.handler,
      async prepare(job, result) {
        const decision = await w.handler.prepare(job, result);
        if (action === 'cancel') f.db.write(tx => controlJob(tx, job.projectId, job.id, { kind: 'cancel' }));
        if (action === 'supersede') w.supersede();
        return decision;
      },
      publish(tx, job, step) {
        w.handler.publish(tx, job, step);
        if (action === 'rollback') throw new Error('late write failed');
      },
    });
    if (action === 'rollback') await assert.rejects(turn, /late write/);
    else await turn;
    assert.equal(w.read().state, action === 'cancel' ? 'cancelled' : action === 'rollback' ? 'interrupted' : 'blocked');
    assert.equal(w.scene().state, 'unbuilt');
    const result = f.state().jobs[0]!.result;
    assert.ok(result?.kind === 'buildPreview' && result.previews.length === 3);
    assert.equal(f.db.read(tx => tx.get('SELECT count(*) n FROM artwork_variants')!.n), 4);
    assert.equal(await f.store.quarantineOrphans(), 0);
  });
}
test('invalid opening blocks dispatch and reports how to correct the plan', async t => {
  const f = await fixture(t, plan => { plan.grid.opening.x = 0; });
  const w = worker(f);
  await w.turn();
  assert.equal(w.read().state, 'blocked');
  assert.equal(w.calls.length, 0);
  assert.match(JSON.stringify(f.state().chat), /opening/);
});

test('rejects holes, blocked cells and opaque props, stopping at six retries across layers', async t => {
  const f = await fixture(t);
  const w = worker(f);
  damage(w, r => {
    const n = w.calls.length;
    if ([3, 6, 9].includes(n)) return;
    const v = r.layer!.variant;
    if (!v) r.rgba[3] = 0;
    else if (r.layer!.opening) {
      const p = 20 * 216 + 20;
      v.alpha[p] = r.rgba[p * 4 + 3] = 255;
    } else {
      v.alpha.fill(255);
      for (let p = 3; p < r.rgba.length; p += 4) r.rgba[p] = 255;
    }
  });
  // Regenerated frames have a 512-wide provider raster. Supply a solid
  // reference for the frame so the adapter can punch the approved opening.
  await w.until(() => w.read().state === 'blocked');
  assert.equal(w.read().retries, 6);
  assert.equal(w.calls.length, 10);
  assert.equal(w.scene().state, 'unbuilt');
  assert.deepEqual(w.calls.slice(3, 6).map(c => c.operation.kind), ['extract', 'regenerate', 'regenerate']);
  for (const call of w.calls.filter(c => c.operation.kind === 'regenerate')) {
    assert.deepEqual(call.workflow, { id: 'flux-variant', version: 'v1' });
  }
});

test('the API can restart between previews, pause, resume and read the same finished job', async t => {
  const f = await fixture(t);
  const w = worker(f);
  const password = await hash('test');
  f.db.write(tx => tx.run('UPDATE accounts SET password_hash = ?', password));
  const { createApi } = await import('../apps/api/http.ts');
  const key = randomBytes(32), origin = 'https://studio.example';
  const path = '/projects/' + f.scope.projectId + '/jobs';
  async function start() {
    const db = openDatabase(f.path);
    const api = await createApi({ db, origin, key, artworkRoot: f.root });
    await api.init();
    return { api, close: async () => { await api.close(); db.close(); } };
  }
  const first = await start();
  const guest = await first.api.inject('/session');
  function session(response: typeof guest) {
    return { origin, cookie: String(response.headers['set-cookie']).split(';')[0]!,
      'x-csrf-token': String(response.json().csrfToken) };
  }
  const signed = await first.api.inject({ method: 'POST', url: '/session', headers: session(guest),
    payload: { username: 'ada', password: 'test' } });
  const headers = session(signed);
  await w.until(() => w.calls.length === 1);
  const before = await first.api.inject({ url: path, headers });
  assert.equal(before.json().jobs[0].result.kind, 'buildPreview');
  await first.close();
  await w.turn();
  const second = await start();
  try {
    const control = (kind: string) => second.api.inject({ method: 'POST', url: path + '/' + f.id + '/control',
      headers, payload: { kind } });
    assert.equal((await control('pause')).json().state, 'paused');
    assert.equal(await w.turn(), false);
    assert.equal((await control('resume')).json().state, 'queued');
    await w.until(() => w.read().state === 'completed');
    const after = (await second.api.inject({ url: path, headers })).json();
    assert.equal(after.jobs.length, 1);
    assert.equal(after.jobs[0].id, f.id);
    assert.equal(after.jobs[0].result.kind, 'build');
    assert.equal(after.jobs[0].result.previews.length, 4);
    assert.equal(w.calls.length, 4);
    assert.ok(after.cursor > before.json().cursor);
  } finally {
    await second.close();
  }
});

function reference() {
  const rgba = Buffer.alloc(40 * 80 * 4);
  for (let y = 10; y < 70; y++) {
    for (let x = 10; x < 30; x++) rgba.set([200, 100, 50, 255], (y * 40 + x) * 4);
  }
  return { dimensions: { width: 40, height: 80 }, rgba };
}

for (const edit of ['move', 'plate changes', 'plate detail', 'neighbor detail', 'lock', 'pivot conflict', 'unreliable', 'cancel']) {
  test('targeted review keeps the initial revision and respects ' + edit, async t => {
    const f = await fixture(t, plan => {
      if (edit === 'neighbor detail') {
        const right = plan.elements.find(e => e.id === 'right')!;
        assert.ok(right.kind === 'prop');
        right.region.x = 26;
      }
    });
    const w = worker(f);
    const handler = buildHandler(f.db, f.root, w.guard, async (_plan, e) => e.id === 'left' ? reference() : null);
    damage(w, result => {
      const layer = result.layer!;
      if (edit === 'plate detail' && layer.operation.kind === 'inpaint') {
        for (let y = 86; y < 90; y++) result.rgba.fill(255, (y * 320 + 41) * 4, (y * 320 + 45) * 4);
      }
      if (edit === 'neighbor detail' && layer.operation.kind === 'extract' && layer.operation.region.x === 26) {
        const variant = layer.variant!;
        variant.effects!.glow.fill(0);
        variant.effects!.shadow.fill(0);
        result.rgba.fill(0);
        for (let y = 2; y < 6; y++) result.rgba.fill(255, (y * 40 + 15) * 4, (y * 40 + 19) * 4);
        variant.alpha.set(result.rgba.filter((_, i) => i % 4 === 3));
      }
      if (layer.operation.kind === 'inpaint' && edit === 'plate changes') {
        // Cross both prop crops with a band, then overflow the comparison
        // budget with disconnected marks in the sky.
        result.rgba.fill(255, 160 * 320 * 4, 190 * 320 * 4);
        for (let i = 0; i < 60; i++) {
          const start = ((2 + 4 * Math.floor(i / 30)) * 320 + 5 + i % 30 * 10) * 4;
          result.rgba.fill(255, start, start + 16);
        }
      }
      if (layer.operation.kind === 'extract' && layer.operation.region.x === 6) {
        for (let p = 0; p < 30 * 40; p++) layer.variant!.alpha[p] = result.rgba[p * 4 + 3] = 0;
      }
      if ((edit === 'move' || edit === 'lock') && layer.operation.kind === 'extract' && layer.variant?.effects) {
        layer.lightingClearance = 'tight';
      }
      if (layer.operation.kind === 'regenerate' && edit !== 'unreliable') {
        // A known-good synthetic registration. Natural resampling is tested
        // separately and must remain an alternative when coverage differs.
        result.rgba.set(reference().rgba);
        layer.variant!.alpha.set(result.rgba.filter((_, i) => i % 4 === 3));
        layer.variant!.unmasked.set(result.rgba);
        for (let p = 3; p < result.rgba.length; p += 4) layer.variant!.unmasked[p] = 255;
        layer.lightingClearance = 'clear';
      }
    });
    await w.until(() => w.read().progress === 0.9, handler);
    const first = w.scene();
    assert.ok(first.state === 'built');
    const left = first.hierarchy.elements.find(e => e.id === 'left')!;
    assert.ok(left.kind === 'prop');
    assert.equal(w.calls.length, 4);
    if (edit === 'pivot conflict') {
      f.db.write(tx => editScene(tx, f.scope, { commandId: 'pivot', expectedRevision: first.revisionId,
        target: left.id, edit: { type: 'SetPivot', variantId: left.variantId, pivot: { x: 9, y: 14 } } }));
    }
    if (edit === 'move' || edit === 'lock') {
      f.db.write(tx => editScene(tx, f.scope, { commandId: 'manual', expectedRevision: first.revisionId,
        target: left.id, edit: edit === 'move' ? { type: 'MoveElement', position: { x: 107, y: 82 } }
          : { type: 'SetLock', lock: 'artwork' } }));
    }
    await w.turn({ ...handler, async prepare(job, result) {
      const decision = await handler.prepare(job, result);
      if (edit === 'cancel') f.db.write(tx => controlJob(tx, job.projectId, job.id, { kind: 'cancel' }));
      return decision;
    } });
    const live = w.scene();
    assert.ok(live.state === 'built');
    const latest = live.hierarchy.elements.find(e => e.id === 'left')!;
    assert.ok(latest.kind === 'prop');
    const result = f.state().jobs[0]!.result;
    assert.ok(result?.kind === 'build');
    assert.equal(result.revisionId, first.revisionId);
    assert.equal(w.calls[4]!.operation.kind, 'regenerate');
    assert.deepEqual(w.calls[4]!.workflow, { id: 'flux-variant', version: 'v1' });
    assert.equal(result.previews.length, edit === 'cancel' ? 4 : 5);
    if (edit === 'move' || edit === 'lock') {
      const clipped = f.state().chat.entries.map(e => e.message)
        .flatMap(m => m.kind === 'issue' && m.text.includes('clip the glow') ? [m.elementId] : []);
      assert.deepEqual(clipped, edit === 'move' ? ['right'] : ['left', 'right']);
      if (process.env.SCENERRA_BUILD_PROOF) {
        await writeFile(join(process.env.SCENERRA_BUILD_PROOF, edit + '-lighting.json'), JSON.stringify({ clipped }));
      }
    }
    if (edit === 'move' || edit === 'plate changes' || edit.endsWith('detail')) {
      assert.equal(latest.variantId, result.previews[4]);
      assert.equal(live.variants.length, 5);
      if (edit === 'move') assert.equal(live.layouts.landscape.placements.left!.position.x, 107);
      const messages = f.state().chat.entries.map(e => e.message);
      if (edit.endsWith('detail')) {
        const pixels = await renderBuild(f.store, live);
        assert.equal(pixels.rgba[(86 * 320 + 41) * 4], 255);
        const owner = edit === 'plate detail' ? 'plate' : 'right';
        const mark = messages.find(m => m.kind === 'issue' && m.region?.x === 41 && m.region.y === 86);
        assert.ok(mark?.kind === 'issue');
        assert.equal(mark.elementId, owner);
        assert.deepEqual(mark.region, { x: 41, y: 86, width: 4, height: 4 });
        if (process.env.SCENERRA_BUILD_PROOF) {
          await writeFile(join(process.env.SCENERRA_BUILD_PROOF, owner + '-detail.json'), JSON.stringify(mark, null, 2));
        }
      }
      if (edit === 'plate changes') {
        if (process.env.SCENERRA_BUILD_PROOF) {
          await writeFile(join(process.env.SCENERRA_BUILD_PROOF, 'corrected.json'), JSON.stringify(messages, null, 2));
        }
        const regions = messages.filter(m => m.kind === 'issue' && m.elementId === 'plate')
          .map(m => m.kind === 'issue' && m.region);
        for (const area of [full, { x: 0, y: 160, width: 320, height: 30 }]) {
          assert.ok(regions.some(r => r && r.x === area.x && r.y === area.y
            && r.width === area.width && r.height === area.height));
        }
      }
      assert.ok(!messages.some(m => m.kind === 'issue' && m.elementId === 'left'));
      assert.ok(!messages.some(m => m.kind === 'summary' && m.text.includes(left.name)));
      assert.ok(messages.some(m => m.kind === 'issue' && m.elementId === 'right'));
    } else assert.equal(latest.variantId, left.variantId);
    if (edit === 'lock' || edit === 'pivot conflict' || edit === 'unreliable') {
      const project = f.scope.projectId;
      const { variant } = f.db.read(tx => getArtwork(tx, project, result.previews[4]!));
      assert.deepEqual(result.alternatives, [{ elementId: left.id, variant }]);
      if (edit === 'lock' && process.env.SCENERRA_BUILD_PROOF) {
        await writeFile(join(process.env.SCENERRA_BUILD_PROOF, 'locked.json'),
          JSON.stringify({ selected: latest.variantId, result }, null, 2));
      }
      assert.notDeepEqual(variant.effects, first.variants.find(v => v.id === left.variantId)!.effects);
      const events = f.db.read(tx => replay(tx, project, 0));
      assert.ok(events);
      const event = events.map(e => e.event).filter(e => e.type === 'result').at(-1);
      assert.deepEqual(event?.result, result);
      const revisions = new Map([[result.revisionId, project]]);
      f.db.read(tx => validateResult(tx, project, result, revisions));
      assert.equal(JobResult.safeParse({ ...result, previews: result.previews.slice(0, 4) }).success, false);
      const forged = { ...variant, effects: { ...variant.effects!, shadow: variant.effects!.glow } };
      for (const alternative of [{ elementId: 'right', variant }, { elementId: left.id, variant: forged }]) {
        const invalid = { ...result, alternatives: [alternative] };
        assert.throws(() => f.db.write(tx => publishResult(tx, project, f.id, invalid)));
        assert.throws(() => f.db.read(tx => validateResult(tx, project, invalid, revisions)), RecoveryError);
      }
    } else assert.equal(result.alternatives, undefined);
    assert.equal(w.read().state, edit === 'cancel' ? 'cancelled' : 'completed');
  });
}
test('tight lighting is flagged without a speculative regeneration', async t => {
  const f = await fixture(t);
  const w = worker(f);
  damage(w, result => {
    const layer = result.layer!;
    if (layer.operation.kind === 'extract' && layer.operation.region.x === 274) layer.lightingClearance = 'tight';
  });
  await w.until(() => w.read().state === 'completed');
  const issues = f.state().chat.entries.map(e => e.message).filter(m => m.kind === 'issue');
  assert.ok(issues.some(issue => issue.elementId === 'right' && issue.text.includes('glow')));
  assert.equal(w.calls.length, 4);
});

test('a corrected confirmation starts a distinct build after a blocked opening', async t => {
  const f = await fixture(t, plan => { plan.grid.opening.x = 0; });
  const first = worker(f);
  await first.turn();
  assert.equal(first.read().state, 'blocked');
  const payload = structuredClone(f.payload);
  payload.approval.approvalId = 'corrected';
  payload.approval.planRevision++;
  payload.approval.grid.opening.x = 60;
  const { id } = f.db.write(tx => submitJob(tx, f.scope.projectId, 'corrected', payload));
  const next = worker({ ...f, payload, id });
  await next.until(() => next.read().state === 'completed');
  assert.equal(next.scene().state, 'built');
  assert.equal(first.read().state, 'blocked');
});

async function confirmed(t: TestContext, change?: Parameters<typeof fixture>[1]) {
  const f = await fixture(t, change);
  const { db, scope: { projectId }, payload: { approval: plan } } = f;
  const project = { projectId, sceneId: plan.sceneId, name: 'Garden' };
  const first = db.write(tx => {
    controlJob(tx, projectId, f.id, { kind: 'cancel' });
    const direction = submitJob(tx, projectId, 'concept', {
      kind: 'concept', prompt: artDirection, references: [], dimensions: source,
    });
    const now = Date.now();
    const claim = claimNext(tx, now)!;
    assert.equal(claim.id, direction.id);
    settle(tx, claim, { kind: 'advance', progress: 1, checkpoint: { conceptId } }, {
      canPublish: () => true,
      publish() { publishDirection(tx, { jobId: direction.id, plan, references: [], uncertain: [] }); },
    }, now);
    return confirm(tx, project, { conceptId, planRevision: 1, source, requestId: 'first' }, true);
  });
  return { ...f, project, id: first.job!.id };
}

test('a new confirmation dispatches the empty plate from the approved art direction', async t => {
  const f = await confirmed(t);
  const w = worker(f, currentApproval);
  await w.turn();
  const input = w.handler.input(w.read());
  assert.ok('operation' in input);
  assert.deepEqual(input.workflow, { id: 'flux-scenery', version: 'v1' });
  assert.equal(input.operation.kind, 'inpaint');
  assert.ok(input.operation.prompt.includes(artDirection));
  assert.equal(input.operation.sourceId, f.payload.approval.conceptId);
  assert.ok(Number.isInteger(input.seed));
});

test('new independent approvals direct named and generic props as centered studio assets', async t => {
  const f = await confirmed(t, plan => { plan.elements.find(e => e.id === 'right')!.name = 'Right subject'; });
  const w = worker(f, currentApproval);
  await w.turn();
  const job = w.read();
  const checkpoint = job.checkpoint;
  assert.ok(checkpoint && typeof checkpoint === 'object' && !Array.isArray(checkpoint));
  const frame = w.handler.input({ ...job, checkpoint: { ...checkpoint, previews: ['plate'] } });
  assert.ok('operation' in frame && frame.operation.kind === 'regenerate');
  assert.deepEqual(frame.workflow, { id: 'flux-artwork', version: 'v2' });
  assert.match(frame.operation.prompt, /four complete rails.*200:120.*Approved frame: Gilded frame/si);

  for (const [id, previews] of [['left', ['plate', 'frame']], ['right', ['plate', 'frame', 'left']]] as const) {
    const input = w.handler.input({ ...job, checkpoint: { ...checkpoint, previews: [...previews] } });
    assert.ok('operation' in input && input.operation.kind === 'regenerate');
    assert.deepEqual(input.workflow, { id: 'flux-artwork', version: 'v2' });
    const element = f.payload.approval.elements.find(e => e.id === id);
    assert.ok(element?.kind === 'prop');
    assert.deepEqual(input.operation.region, element.region);
    const { prompt } = input.operation;
    assert.match(prompt, /centered standalone/i);
    assert.match(prompt, /70–80%.*corresponding image dimension/i);
    assert.match(prompt, /entire.*base.*room.*glow and shadow/i);
    assert.match(prompt, /solid neutral studio background/i);
    assert.match(prompt, /omit.*landscape.*horizon/i);
    assert.match(prompt, /placement.*assembly/i);
    assert.match(prompt, /palette.*materials.*style/i);
    assert.ok(prompt.includes(artDirection));
    if (id === 'left') assert.ok(prompt.includes('Approved subject: Left lantern.'));
    else {
      assert.match(prompt, /choose one prominent thematic accent/i);
      assert.doesNotMatch(prompt, /right side|right subject|approved subject/i);
    }
  }
});

test('generic prop roles request distinct identities and leave their positions to assembly', async t => {
  const f = await confirmed(t, plan => {
    plan.elements.find(e => e.id === 'left')!.name = 'Left subject';
    plan.elements.find(e => e.id === 'right')!.name = 'Right subject';
  });
  const w = worker(f, currentApproval);
  await w.turn();
  const job = w.read();
  const checkpoint = job.checkpoint;
  assert.ok(checkpoint && typeof checkpoint === 'object' && !Array.isArray(checkpoint));
  const left = w.handler.input({ ...job, checkpoint: { ...checkpoint, previews: ['plate', 'frame'] } });
  const right = w.handler.input({ ...job, checkpoint: { ...checkpoint, previews: ['plate', 'frame', 'left'] } });
  assert.ok('operation' in left && left.operation.kind === 'regenerate');
  assert.ok('operation' in right && right.operation.kind === 'regenerate');
  assert.notEqual(left.operation.prompt, right.operation.prompt);
  assert.match(left.operation.prompt, /object named for the left role.*signature motif/i);
  assert.match(right.operation.prompt, /object named for the right role.*complementary accessory.*distinct identity/i);
  for (const { prompt } of [left.operation, right.operation]) {
    assert.match(prompt, /one prominent, centered standalone object/i);
    assert.match(prompt, /leave scene placement to assembly/i);
  }
});

test('a new build with an opening touching the frame edge stops before sampling', async t => {
  const f = await fixture(t, plan => { plan.grid.opening.x = 52; });
  const w = worker(f);
  f.db.write(tx => tx.run("UPDATE worker_jobs SET job=json_set(job,'$.checkpoint',json(?)) WHERE id=?", JSON.stringify({
    artDirection, workflows: { inpaint: { id: 'flux-scenery', version: 'v1' }, regenerate: { id: 'flux-artwork', version: 'v1' } },
    previews: [], issues: [], repairs: [],
  }), f.id));
  await w.until(() => w.read().state === 'blocked');
  assert.equal(w.calls.length, 0);
  assert.equal(f.state().jobs.find(j => j.id === f.id)!.result, null);
});

test('an independent frame reports a gap at the approved opening without flagging artistic differences', async t => {
  const f = await confirmed(t);
  const w = worker(f, currentApproval);
  damage(w, result => {
    const layer = result.layer;
    if (!layer?.opening || !layer.variant) return;
    const { width } = result.dimensions;
    for (let y = 0; y < 8; y++) for (let x = 60; x < 120; x++) {
      const pixel = y * width + x;
      layer.variant.alpha[pixel] = result.rgba[pixel * 4 + 3] = 0;
    }
  });
  await w.until(() => w.read().state === 'completed');
  const notes = f.state().chat.entries.map(entry => entry.message);
  assert.ok(notes.some(note => note.kind === 'issue' && note.elementId === 'frame' && /top.*rail/i.test(note.text)));
  assert.ok(!notes.some(note => note.kind === 'issue' && /Visible difference/.test(note.text)));
  assert.equal(w.calls.length, 4);
});

test('an ambiguous independent frame exhausts its own retry budget while keeping the completed plate', async t => {
  const f = await confirmed(t);
  const w = worker(f, currentApproval, (rgba, _width, { operation }) => {
    if (operation.kind === 'regenerate') rgba.fill(255);
  });
  await w.turn();
  await w.turn();
  const preview = f.state().jobs.find(j => j.id === f.id)!.result;
  assert.ok(preview?.kind === 'buildPreview');
  await w.until(() => w.read().state === 'blocked');
  assert.deepEqual(f.state().jobs.find(j => j.id === f.id)!.result, preview);
  assert.equal(w.scene().state, 'unbuilt');
  assert.equal(w.read().retries, 2);
  assert.equal(w.calls.length, 4);
  const frames = w.calls.slice(1);
  assert.ok(frames.every(({ workflow, operation }) => workflow.id === 'flux-artwork' && operation.kind === 'regenerate'
    && operation.region.width === 216));
  assert.equal(new Set(frames.map(call => call.seed)).size, 3);
});

test('Keep strokes stay inside independently generated pixels after applying and restoring a saved correction', async t => {
  const f = await confirmed(t);
  const w = worker(f, currentApproval);
  await w.until(() => w.read().state === 'completed');
  const { scope } = f;
  async function keep(db: Fixture['db'], root: string, attempt: number) {
    const scene = db.read(tx => openScene(tx, scope).scene);
    assert.ok(scene.state === 'built');
    const element = scene.hierarchy.elements.find(e => e.id === 'left');
    assert.ok(element?.kind === 'prop');
    const variant = scene.variants.find(v => v.id === element.variantId)!;
    const { id } = db.write(tx => requestRefinement(tx, scope, { requestId: 'keep-' + attempt,
      sourceId: variant.sourceId, maskId: variant.maskId!, payload: { kind: 'refine', elementId: element.id,
        revisionId: scene.revisionId, variantId: variant.id,
        change: { kind: 'mask', marks: [{ mode: 'keep', radius: 10, points: [{ x: 8, y: 95 }] }] },
      },
    }));
    const active = db === f.db ? w : worker({ ...f, db, root }, currentApproval);
    await active.turn(refinementHandler(db, root));
    const result = db.read(tx => snapshot(tx, scope.projectId).jobs.find(j => j.id === id)!.result);
    assert.ok(result?.kind === 'candidate');
    const saved = db.read(tx => getArtwork(tx, scope.projectId, result.variantId));
    assert.deepEqual(saved.variant.crop.region, { x: 6, y: 84, width: 40, height: 80 });
    db.write(tx => applyCandidate(tx, scope, { requestId: 'apply-keep-' + attempt, elementId: element.id,
      revisionId: scene.revisionId, variantId: variant.id, candidateId: result.variantId,
    }));
  }
  await keep(f.db, f.root, 1);
  const scene = w.scene();
  assert.ok(scene.state === 'built');
  const element = scene.hierarchy.elements.find(e => e.id === 'left');
  assert.ok(element?.kind === 'prop');
  const target = { elementId: element.id, revisionId: scene.revisionId, variantId: element.variantId };
  const color = f.db.write(tx => requestRefinement(tx, scope, {
    requestId: 'color', payload: { kind: 'refine', ...target, change: { kind: 'prompt', prompt: 'Make it blue' } },
  }));
  await w.turn(refinementHandler(f.db, f.root));
  const result = f.state().jobs.find(j => j.id === color.id)!.result;
  assert.ok(result?.kind === 'candidate');
  assert.equal(f.db.read(tx => getArtwork(tx, scope.projectId, result.variantId)).provider, 'local');
  f.db.write(tx => applyCandidate(tx, scope, { requestId: 'apply-color', ...target, candidateId: result.variantId }));
  const restored = await recovered(f);
  try { await keep(restored.db, restored.root, 2); }
  finally { restored.db.close(); }
});

test('saved independent v1 artwork replays the approved build, exact grid and repair methods', async t => {
  const f = await confirmed(t, plan => {
    plan.elements.find(e => e.id === 'right')!.name = 'Right subject';
  });
  const { db, store, scope, root } = f;
  const { projectId } = scope;
  db.write(tx => tx.run("UPDATE worker_jobs SET job=json_set(job,'$.checkpoint.workflows.regenerate.version','v1') WHERE id=?", f.id));
  let obscureOpening = true;
  const w = worker(f, currentApproval, (rgba, _width, { workflow, operation }) => {
    if (!obscureOpening || workflow.id !== 'flux-artwork' || operation.kind !== 'regenerate'
      || operation.region.width !== 216) return;
    // A fully opaque, uniform sample has neither an inner matte edge nor
    // an RGB seam the provider can register as an opening.
    rgba.fill(255);
    obscureOpening = false;
  });
  await w.turn();
  await w.turn();
  const preview = f.state().jobs.find(j => j.id === f.id)!.result;
  assert.ok(preview?.kind === 'buildPreview');
  assert.equal(preview.previews.length, 1);
  const firstPlate = db.read(tx => getArtwork(tx, projectId, preview.previews[0]!));
  assert.equal(firstPlate.variant.sourceId, firstPlate.variant.id);
  assert.deepEqual(await sharp((await store.read(projectId, firstPlate.variant.id)).bytes).raw().toBuffer(), plate);
  assert.equal(w.scene().state, 'unbuilt');

  const beforeFrame = w.read();
  const freshHandler = buildHandler(db, root, currentApproval, async () => { throw new Error('Unexpected extraction review'); });
  assert.deepEqual(freshHandler.input(beforeFrame), w.handler.input(beforeFrame));
  await w.turn(freshHandler);
  assert.equal(w.read().state, 'queued');
  assert.equal(w.read().stepRetries, 1);
  assert.deepEqual(f.state().jobs.find(j => j.id === f.id)!.result, preview);
  await w.until(() => w.read().state === 'completed', freshHandler);
  const [, frameFailure, frame, left, right] = w.calls;
  for (const [index, input] of [frameFailure!, frame!, left!, right!].entries()) {
    assert.deepEqual(input.workflow, { id: 'flux-artwork', version: 'v1' });
    assert.equal(input.operation.kind, 'regenerate');
    assert.ok(input.operation.prompt.includes(artDirection));
    assert.ok(Number.isInteger(input.seed));
    assert.match(input.operation.prompt, index < 2 ? /four complete rails.*200:120.*Gilded frame/si
      : index === 2 ? /entire object and its base.*Approved subject: Left lantern/si
      : /foreground subject described for the right side/i);
    if (index < 2) assert.match(input.operation.prompt, /8 pixels from the left and 8 from the top.*8 top, 8 right, 8 bottom and 8 left/s);
  }
  assert.ok(right!.operation.kind === 'regenerate');
  assert.equal(right!.operation.prompt,
    'Paint one isolated foreground object on a plain solid backdrop, with a clean silhouette. '
    + 'Show the entire object and its base or feet with clear margin on every side. '
    + 'Use the concept palette, materials and style. Omit other objects, scenery, ground shadows and text.\n'
    + 'Use the foreground subject described for the right side. If unspecified, choose one suited to the setting.\n'
    + `Concept direction: ${artDirection}`);
  assert.notEqual(frameFailure!.seed, frame!.seed);
  assert.deepEqual(frameFailure!.operation, frame!.operation);
  assert.equal(new Set(w.calls.map(call => call.seed)).size, 5);

  const scene = w.scene();
  assert.ok(scene.state === 'built');
  assert.deepEqual(scene.grid, f.payload.approval.grid);
  assert.equal(scene.grid.symbols.length, 15);
  const frameVariant = scene.variants.find(v => v.assetId === 'frame')!;
  const framePixels = await sharp((await store.read(projectId, frameVariant.id)).bytes).ensureAlpha().raw().toBuffer();
  for (let y = 8; y < 128; y++) {
    for (let x = 8; x < 208; x++) assert.equal(framePixels[(y * 216 + x) * 4 + 3], 0);
  }
  const prop = scene.variants.find(v => v.assetId === 'left')!;
  const propRecord = db.read(tx => getArtwork(tx, projectId, prop.id));
  assert.ok(prop.effects && prop.maskId);
  assert.deepEqual(propRecord.settings.operation, left!.operation);
  assert.equal(propRecord.settings.seed, left!.seed);
  const propSource = await sharp((await store.read(projectId, prop.sourceId)).bytes).raw().toBuffer();
  // The registered prop source contains only its generated crop. The old
  // frame's pixels from the concept would appear at this location in a stitch.
  assert.deepEqual([...propSource.subarray((25 * 320 + 53) * 4, (25 * 320 + 54) * 4)], [0, 0, 0, 255]);
  db.write(tx => editScene(tx, scope, { commandId: 'move-first', target: 'left', expectedRevision: scene.revisionId,
    edit: { type: 'MoveElement', position: { x: 100, y: 175 } } }));
  const moved = w.scene();
  assert.ok(moved.state === 'built');
  assert.deepEqual(moved.layouts.landscape.placements.right, scene.layouts.landscape.placements.right);

  const before = await renderBuild(store, scene);
  const after = await renderBuild(store, moved);
  const originalPropPixel = (110 * source.width + 26) * 4;
  const originalPlatePixel = [...plate.subarray(originalPropPixel, originalPropPixel + 4)];
  assert.notDeepEqual([...before.rgba.subarray(originalPropPixel, originalPropPixel + 4)], originalPlatePixel);
  assert.deepEqual([...after.rgba.subarray(originalPropPixel, originalPropPixel + 4)], originalPlatePixel);

  const repair = (elementId: string, strategy?: 'extract' | 'reconstruct', workflow?: 'latest') => db.write(tx => {
    const issueId = reportIssue(tx, projectId, f.id, { elementId, text: 'Inspect this artwork.' });
    const action = { kind: 'retryElement', elementId, issueId, ...(strategy && { strategy }), ...(workflow && { workflow }) } as const;
    const { id } = changeJob(tx, projectId, f.id, { ...action, requestId: `repair-${elementId}-${strategy ?? workflow ?? 'saved'}` });
    freezeRetry(tx, scope, id, { ...action, jobId: f.id });
    return { id, spec: frozen(tx, projectId, id) };
  });
  const repeat = repair('left');
  assert.deepEqual(repeat.spec.workflow, left!.workflow);
  assert.deepEqual(repeat.spec.operation, left!.operation);
  await w.turn(refinementHandler(db, root));
  const candidate = f.state().jobs.find(j => j.id === repeat.id)!.result;
  assert.ok(candidate?.kind === 'candidate');
  assert.deepEqual(w.scene(), moved);
  const extraction = repair('left', 'extract');
  assert.deepEqual(extraction.spec.workflow, { id: 'biref-cut', version: 'v4' });
  assert.equal(extraction.spec.operation.kind, 'extract');
  assert.equal(extraction.spec.operation.sourceId, prop.sourceId);
  const fallback = repair('plate', 'reconstruct');
  assert.deepEqual(fallback.spec.workflow, { id: 'flux-plate', version: 'v6' });
  assert.equal(fallback.spec.operation.kind, 'inpaint');
  assert.equal(fallback.spec.operation.sourceId, conceptId);
  const upgrade = repair('right', undefined, 'latest');
  assert.deepEqual(upgrade.spec.workflow, { id: 'flux-artwork', version: 'v2' });
  assert.deepEqual(upgrade.spec.operation, right!.operation);

  const { db: reopened, root: restored } = await recovered(f);
  try {
    const saved = reopened.read(tx => openScene(tx, scope).scene);
    assert.deepEqual(saved, moved);
    assert.ok(saved.state === 'built');
    assert.deepEqual((await renderBuild(artworkStore(reopened, restored), saved)).rgba, after.rgba);
    assert.deepEqual(reopened.read(tx => getJob(tx, projectId, f.id))?.checkpoint, w.read().checkpoint);
    assert.deepEqual(reopened.read(tx => frozen(tx, projectId, fallback.id)), fallback.spec);
    assert.deepEqual(reopened.read(tx => frozen(tx, projectId, upgrade.id)), upgrade.spec);
  } finally { reopened.close(); }

  const refine = refinementHandler(db, root);
  await w.turn(refine);
  await w.turn(refine);
  await w.turn(refine);
  for (const { id, spec } of [extraction, fallback, upgrade]) {
    const result = f.state().jobs.find(j => j.id === id)!.result;
    assert.ok(result?.kind === 'candidate');
    assert.deepEqual(db.read(tx => getArtwork(tx, projectId, result.variantId)).workflow, spec.workflow);
  }
  assert.deepEqual(w.scene(), moved);
});

test('exhausted artwork retries unlock Edit Plan and a new confirmation', async t => {
  const f = await confirmed(t);
  const { db, project, scope: { projectId }, payload: { approval: plan } } = f;
  const failed = worker(f, currentApproval);
  damage(failed, r => { if (r.layer?.variant?.effects) delete r.layer.variant; });
  await failed.until(() => ['blocked', 'failed'].includes(failed.read().state));
  assert.equal(db.read(tx => concepts(tx, projectId).current?.canEdit), true);
  const next = db.write(tx => {
    const draft = editPlan(tx, project, plan.approvalId);
    return confirm(tx, project, { conceptId, planRevision: draft.plan.planRevision, source, requestId: 'again' }, true);
  });
  const active = worker({ ...f, id: next.job!.id, payload: next.frozen }, currentApproval);
  await active.until(() => active.read().state === 'completed');
  assert.equal(active.scene().state, 'built');
  assert.equal(db.read(tx => concepts(tx, projectId).current?.canEdit), false);
});

test('a near-copy of the concept cannot stand in for an empty plate', async t => {
  const f = await fixture(t);
  const w = worker(f);
  damage(w, result => {
    if (result.layer?.operation.kind !== 'inpaint') return;
    result.rgba.set(concept);
    result.rgba[0] = result.rgba[0]! ^ 1;
    if (w.calls.length > 1) {
      // Change the sky and introduce small colour drift across the copied subjects.
      result.rgba.fill(255, 0, 320 * 18 * 4);
      for (let i = 320 * 18 * 4; i < result.rgba.length; i += 4) result.rgba[i]! += 3;
    }
  });
  await w.turn();
  await w.turn();
  assert.equal(w.read().retries, 1);
  await w.until(() => w.read().state === 'blocked');
  assert.equal(w.read().retries, 2);
  assert.equal(w.scene().state, 'unbuilt');
  assert.equal(f.state().jobs[0]!.result, null);
});

for (const subject of ['whole painting', 'all subjects', 'only the frame', 'only the left prop', 'darkened', 'recolored backdrop']) {
  test('blocks retained contours with a color offset on ' + subject, async t => {
    const f = await fixture(t);
    const w = worker(f);
    damage(w, result => {
      if (result.layer?.operation.kind !== 'inpaint') return;
      for (let i = 0; i < concept.length; i += 4) {
        const x = i / 4 % source.width;
        if (subject === 'only the frame' && (x < 52 || x >= 268)) continue;
        if (subject === 'only the left prop' && x >= 46) continue;
        const offset = subject === 'recolored backdrop' ? 44 : 17;
        const shift = subject === 'whole painting' || concept[i] === 30 ? offset : 0;
        for (let c = i; c < i + 3; c++) {
          result.rgba[c] = subject === 'darkened' ? Math.round(concept[c]! * 0.7) : concept[c]! + shift;
        }
      }
    });
    await w.until(() => ['completed', 'blocked'].includes(w.read().state));
    assert.equal(w.read().state, 'blocked');
    assert.equal(w.read().retries, 2);
    assert.equal(w.scene().state, 'unbuilt');
    if (['whole painting', 'darkened', 'recolored backdrop'].includes(subject) && process.env.SCENERRA_BUILD_PROOF) {
      const name = subject === 'whole painting' ? 'shifted' : subject.split(' ')[0]!;
      await writeFile(join(process.env.SCENERRA_BUILD_PROOF, name + '.json'),
        JSON.stringify({ state: w.read().state, retries: w.read().retries, scene: w.scene().state }, null, 2));
    }
  });
}

for (const keepFrame of [true, false]) {
  test('detailed opening with ' + (keepFrame ? 'copied frame' : 'removed frame'), async t => {
    const detailed = Buffer.from(concept);
    for (let i = 0; i < 15; i++) {
      const x = 65 + (i % 5) * 40, y = 35 + Math.floor(i / 5) * 40;
      for (let j = y; j < y + 30; j++) detailed.fill(255, (j * 320 + x) * 4, (j * 320 + x + 30) * 4);
    }
    const art = await sharp(detailed, { raw: { ...source, channels: 4 } }).png().toBuffer();
    const f = await fixture(t, undefined, art);
    const w = worker(f);
    damage(w, result => {
      if (result.layer?.operation.kind !== 'inpaint') return;
      // Either keep just the rails or just the scenery visible through them.
      for (let y = 22; y < 158; y++) {
        for (let x = 52; x < 268; x++) {
          const i = (y * 320 + x) * 4;
          if ((concept[i] === 202) === keepFrame) result.rgba.set(detailed.subarray(i, i + 4), i);
        }
      }
    });
    await w.until(() => ['completed', 'blocked'].includes(w.read().state));
    assert.equal(w.read().state, keepFrame ? 'blocked' : 'completed');
    assert.equal(w.read().retries, keepFrame ? 2 : 0);
    if (!keepFrame) {
      const warnings = f.state().chat.entries.map(e => e.message)
        .filter(m => m.kind === 'issue' && m.text.includes('residual'));
      assert.equal(warnings.length, 1);
      const warning = warnings[0]!;
      assert.ok(warning.kind === 'issue');
      assert.equal(warning.elementId, 'plate');
      assert.deepEqual(warning.region, f.payload.approval.grid.opening);
      assert.match(warning.text, /possible.*painted symbols/i);
      assert.match(warning.text, /scenery/i);
      if (process.env.SCENERRA_BUILD_PROOF) {
        await writeFile(join(process.env.SCENERRA_BUILD_PROOF, 'opening.json'),
          JSON.stringify({ state: w.read().state, retries: w.read().retries, warning }, null, 2));
      }
    }
  });
}

test('partial contour matches leave a specific plate warning', async t => {
  const f = await fixture(t);
  const w = worker(f);
  damage(w, result => {
    if (result.layer?.operation.kind !== 'inpaint') return;
    for (let y = 94; y < 134; y++) {
      for (let x = 16; x < 36; x++) result.rgba.set([217, 117, 67, 255], (y * 320 + x) * 4);
    }
  });
  await w.until(() => w.read().state === 'completed');
  assert.ok(f.state().chat.entries.some(({ message: m }) => m.kind === 'issue' && m.elementId === 'plate'
    && m.region?.x === 6 && m.text.includes('residual')));
});

test('the first probe reports a missing dependency without dispatching', async t => {
  const f = await confirmed(t);
  const w = worker(f, currentApproval);
  w.provider.probe = async () => 'missing_dependency';
  await w.until(() => w.read().state === 'blocked');
  assert.equal(w.calls.length, 0);
  const last = f.state().chat.entries.at(-1)!.message;
  assert.ok(last.kind === 'summary' && /dependency/i.test(last.text));
});

test('only an unexpired reservation for this exact frozen approval can explain a stop', async t => {
  const f = await confirmed(t);
  const w = worker(f, currentApproval);
  await w.turn();
  f.db.write(tx => {
    const first = reserveNext(tx, 100)!;
    settle(tx, first, { kind: 'offline' }, w.handler, 101);
    const job = reserveNext(tx, 2000)!;
    assert.equal(job.state, 'waiting');
    assert.deepEqual(reservedApproval(tx, job, 2001), job.payload);
    assert.equal(currentApproval(tx, job), undefined);
    for (const change of [{ claim: first.claim }, { projectId: 'another' }, { id: 'another' },
      { attempt: job.attempt + 1 }, { reservedUntil: job.reservedUntil + 1 }, { payload: {} }]) {
      assert.equal(reservedApproval(tx, { ...job, ...change }, 2001), undefined);
    }
    assert.equal(reservedApproval(tx, job, job.reservedUntil), undefined);
    tx.run("UPDATE concept_approvals SET frozen = json_set(frozen, '$.approval.planRevision', 99)");
    assert.equal(reservedApproval(tx, job, 2001), undefined);
  });
});

for (const reason of ['expired', 'cancelled', 'superseded']) {
  test(reason + ' probes cannot notify the artist', async t => {
    const f = await confirmed(t);
    const w = worker(f, currentApproval);
    await w.turn();
    const before = f.state().chat;
    f.db.write(tx => {
      const reservation = reserveNext(tx, 100)!;
      assert.equal(currentApproval(tx, reservation), undefined);
      if (reason === 'cancelled') controlJob(tx, f.scope.projectId, f.id, { kind: 'cancel' });
      if (reason === 'superseded') tx.run('UPDATE concept_approvals SET superseded = 1');
      settle(tx, reservation, { kind: 'blocked' }, w.handler, reason === 'expired' ? reservation.reservedUntil : 101);
    });
    assert.deepEqual(f.state().chat, before);
    assert.equal(w.scene().state, 'unbuilt');
  });
}

async function damagedPair(t: TestContext) {
  const f = await confirmed(t);
  // Replay a job enqueued by the legacy writer before its first dispatch.
  f.db.write(tx => tx.run("UPDATE worker_jobs SET job=json_set(job,'$.checkpoint',NULL) WHERE id=?", f.id));
  const w = worker(f, currentApproval);
  const handler = buildHandler(f.db, f.root, currentApproval, async () => reference());
  damage(w, result => {
    const layer = result.layer!;
    if (layer.operation.kind === 'extract' && layer.variant?.effects) {
      for (let p = 0; p < 30 * 40; p++) layer.variant.alpha[p] = result.rgba[p * 4 + 3] = 0;
    }
  });
  await w.until(() => w.read().progress === 0.9, handler);
  return { f, w, handler };
}

test('successive saved alternatives stay registered to their own prop', async t => {
  const { f, w, handler } = await damagedPair(t);
  const paused = w.read();
  const checkpoint = structuredClone(paused.checkpoint);
  assert.ok(checkpoint && typeof checkpoint === 'object' && 'workflows' in checkpoint);
  const workflows = checkpoint.workflows;
  assert.ok(workflows && typeof workflows === 'object');
  const saved = { id: 'flux-variant', version: 'v2' };
  const replay = handler.input({ ...paused, checkpoint: { ...checkpoint, workflows: { ...workflows, regenerate: saved } } });
  assert.ok('workflow' in replay);
  assert.deepEqual(replay.workflow, saved);
  await w.until(() => w.read().state === 'completed', handler);
  const result = f.state().jobs.find(j => j.id === f.id)!.result;
  assert.ok(result?.kind === 'build');
  assert.deepEqual(result.alternatives?.map(a => [a.elementId, a.variant.id]),
    [['left', result.previews[4]], ['right', result.previews[5]]]);
  const live = w.scene();
  assert.ok(live.state === 'built');
  assert.equal(live.revisionId, result.revisionId);
});

test('a blocked repair probe retains the comparison and both findings', async t => {
  const { f, w, handler } = await damagedPair(t);
  w.provider.probe = async () => 'unknown_workflow';
  await w.turn(handler);
  assert.equal(w.read().state, 'blocked');
  const messages = f.state().chat.entries.map(e => e.message);
  assert.ok(messages.some(m => m.kind === 'summary' && /workflow/i.test(m.text)));
  for (const id of ['left', 'right']) {
    assert.ok(messages.some(m => m.kind === 'issue' && m.elementId === id && m.text.includes('missing')));
  }
});

test('one exhausted repair does not abandon the other prop or lose the usable scene', async t => {
  const { f, w, handler } = await damagedPair(t);
  const run = w.provider.run;
  const regions: number[] = [];
  w.provider.run = async (input, signal) => {
    assert.ok(input.operation.kind === 'regenerate');
    regions.push(input.operation.region.x);
    if (input.operation.region.x === 6) throw Object.assign(new Error('failed repair'), { kind: 'failed' });
    return run(input, signal);
  };
  await w.until(() => ['completed', 'failed'].includes(w.read().state), handler);
  assert.deepEqual(regions, [6, 6, 6, 274]);
  assert.equal(w.read().retries, 2);
  assert.equal(w.read().state, 'completed');
  assert.equal(w.scene().state, 'built');
  const issues = f.state().chat.entries.map(e => e.message).filter(m => m.kind === 'issue');
  assert.ok(issues.some(m => m.elementId === 'left' && /retry/i.test(m.text)));
});

test('exhausting all optional corrections completes review with both props flagged', async t => {
  const { f, w, handler } = await damagedPair(t);
  const attempts: number[] = [];
  w.provider.run = async input => {
    assert.ok(input.operation.kind === 'regenerate');
    attempts.push(input.operation.region.x);
    throw Object.assign(new Error('failed repair'), { kind: 'failed' });
  };
  await w.until(() => w.read().state === 'completed', handler);
  assert.deepEqual(attempts, [6, 6, 6, 274, 274, 274]);
  assert.equal(w.read().retries, 4);
  assert.equal(w.read().progress, 1);
  assert.equal(w.scene().state, 'built');
  const messages = f.state().chat.entries.map(e => e.message);
  assert.deepEqual(messages.filter(m => m.kind === 'issue' && m.text.includes('exhausted'))
    .map(m => m.kind === 'issue' && m.elementId), ['left', 'right']);
  assert.equal(messages.at(-1)?.kind, 'summary');
});

test('losing a commit response never quarantines a committed plate', async t => {
  const f = await fixture(t);
  const w = worker(f);
  await w.turn();
  const { write } = f.db;
  let published = false;
  const uncertain = {
    ...f.db,
    write<T>(work: Parameters<typeof write<T>>[0]) {
      const result = write(work);
      if (published) {
        published = false;
        throw new Error('lost commit response');
      }
      return result;
    },
  };
  await assert.rejects(runTurn(uncertain, w.provider, {
    ...w.handler, publish(tx, job, step) {
      w.handler.publish(tx, job, step);
      published = true;
    },
  }), /lost commit response/);
  const result = f.state().jobs[0]!.result;
  assert.ok(result?.kind === 'buildPreview');
  assert.equal((await f.store.read(f.scope.projectId, result.previews[0]!)).width, 320);
  assert.equal(w.read().state, 'queued');
});
