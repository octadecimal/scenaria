import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hash } from '@node-rs/argon2';
import { preview } from 'vite';
import { openApiDatabase } from '../apps/api/database.ts';
import type { createApi as CreateApi } from '../apps/api/http.ts';
import { creativeWorker } from '../apps/worker/creative.ts';
import { runWorker, type Handler } from '../apps/worker/runner.ts';
import { artworkStore } from '../libs/artwork/index.ts';
import { OperationInput } from '../libs/contracts/index.ts';
import { publishResult, submitJob } from '../libs/jobs/index.ts';
import { createProject, insertAccount } from '../libs/projects/index.ts';
import { claimNext, settle } from '../libs/queue/index.ts';
import type { LocalDesign } from '../libs/refinements/index.ts';
import { initialize } from '../libs/revisions/index.ts';
import { syntheticImages } from '../libs/testing/images.ts';
import { seedArtwork } from './revision-fixture.ts';
import { baselineSeed, bronze, cropSize, lanternCoverage, redesignProvider } from './redesign-provider.ts';

async function freePort() {
  const socket = createServer();
  await new Promise<void>((resolve, reject) => { socket.once('error', reject).listen(0, '127.0.0.1', resolve); });
  const address = socket.address();
  await new Promise<void>((resolve, reject) => { socket.close(error => error ? reject(error) : resolve()); });
  assert.ok(address && typeof address === 'object');
  return address.port;
}

function baselineImages() {
  const images = syntheticImages();
  const { width, height } = cropSize;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const coverage = lanternCoverage(x, y, 73) ? 255 : 0;
    const i = 4 * (y * width + x);
    images.get('left-1')!.set([...bronze, coverage], i);
    images.get('left-cutout')!.set([255, 255, 255, coverage], i);
    const rgb = lanternCoverage(x, y, 75) ? bronze : [150, 150, 150];
    images.get('painting')!.set([...rgb, 255], 4 * ((y + 84) * 320 + x + 6));
  }
  return images;
}

export async function redesignPreview(port = 0, plannedSeeds?: readonly number[], mode?: LocalDesign['family'] | 'comparison') {
  const localComparison = mode === 'comparison';
  const family = localComparison ? undefined : mode;
  // Use the packaged API entry point so Playwright need not transpile decorators.
  const apiModule = new URL('../dist/node/apps/api/http.js', import.meta.url);
  const { createApi } = await import(apiModule.href) as { createApi: typeof CreateApi };
  const origin = 'http://127.0.0.1:' + (port || await freePort());
  const path = mkdtempSync(join(tmpdir(), 'scenerra-redesign-'));
  const artworkRoot = join(path, 'art');
  const stop = new AbortController();
  let db: Awaited<ReturnType<typeof openApiDatabase>> | undefined;
  let api: Awaited<ReturnType<typeof createApi>> | undefined;
  let ui: Awaited<ReturnType<typeof preview>> | undefined;
  let fixture: Awaited<ReturnType<typeof redesignProvider>> | undefined;
  let loop: Promise<void> | undefined;
  const close = async () => {
    stop.abort();
    try { await loop; } finally {
      const results = await Promise.allSettled([api?.close(), ui?.close(), fixture?.close()]);
      db?.close();
      rmSync(path, { recursive: true, force: true });
      await Promise.all(results.map(result => result.status === 'rejected' ? Promise.reject(result.reason) : undefined));
    }
  };
  try {
    const database = db = await openApiDatabase(join(path, 'fixture.sqlite'));
    type ManifestEntry = { seed: number; inputs: OperationInput[]; runs: OperationInput[] };
    const manifest = new Map<string, ManifestEntry>();
    function planSeed(job: string) {
      const seed = plannedSeeds ? plannedSeeds[manifest.size] : baselineSeed;
      assert.notEqual(seed, undefined, 'No seed planned for the next redesign job');
      const entry: ManifestEntry = { seed: seed!, inputs: [], runs: [] };
      manifest.set(job, entry);
      return entry;
    }
    api = await createApi({ db, origin, key: randomBytes(32), artworkRoot, localComparison,
      ...(family && { localDesign: { family, seed: job => planSeed(job).seed } }) });
    const digest = await hash('test');
    const ownerId = database.write(tx => insertAccount(tx, 'artist', digest));
    const { projectId, sceneId } = database.write(tx => createProject(tx, ownerId, {
      name: 'Redesign baseline', requestId: 'redesign-baseline',
    }).project);
    const scope = { ownerId, projectId };
    const { plan, command } = await seedArtwork(database, path, projectId, sceneId, 'left-2', baselineImages(), record => {
      if (record.variant.assetId === 'left') record.variant.pivot = { x: 20, y: 73 };
    });
    database.write(tx => {
      const job = submitJob(tx, projectId, 'build', { kind: 'build', approval: plan, references: [] });
      const now = Date.now();
      const claim = claimNext(tx, now);
      assert.equal(claim?.id, job.id);
      settle(tx, claim!, { kind: 'advance', progress: 1, checkpoint: null }, {
        canPublish: () => true,
        publish() {
          const { scene } = initialize(tx, scope, plan, command, 'Build');
          publishResult(tx, projectId, job.id, { kind: 'build', revisionId: scene.revisionId,
            previews: scene.variants.map(variant => variant.id) });
        },
      }, now);
    });
    const fake = fixture = await redesignProvider(localComparison);
    const worker = creativeWorker(database, artworkRoot, { localRedesign: !!family, localComparison });
    const adapter = worker.provider(fake.origin);
    let expectedRun: { input: OperationInput; entry: ManifestEntry } | undefined;
    const handler: Handler = { ...worker.handler, input(job) {
      expectedRun = undefined;
      const step = worker.handler.input(job);
      if ('local' in step || step.operation.kind !== 'regenerate') return step;
      const id = family ?? 'flux-variant';
      assert.deepEqual(step.workflow, { id, version: id === 'flux-variant' ? 'v4' : 'v1' });
      const entry = manifest.get(job.id) ?? planSeed(job.id);
      if (family) assert.equal(step.seed, entry.seed);
      const input = OperationInput.parse({ ...step, requestId: job.claim, seed: entry.seed });
      entry.inputs.push(input);
      expectedRun = { input, entry };
      return { ...step, seed: entry.seed };
    } };
    const provider = { ...adapter, run(input: OperationInput, signal: AbortSignal) {
      if (input.operation.kind === 'regenerate') {
        assert.ok(expectedRun);
        assert.deepEqual(input, expectedRun.input);
        expectedRun.entry.runs.push(input);
      }
      return adapter.run(input, signal);
    } };
    await api.listen(0, '127.0.0.1');
    ui = await preview({
      configFile: false, build: { outDir: 'dist/harness' },
      preview: { host: '127.0.0.1', port: Number(new URL(origin).port), strictPort: true, cors: false,
        proxy: { '^/(projects|session|concepts)(/|$)': { target: await api.getUrl() } } },
    });
    // Exercise the production seed and dispatch path for paired actions.
    loop = localComparison ? runWorker(database, adapter, worker.handler, stop.signal, { pollMs: 50 })
      : runWorker(database, provider, handler, stop.signal, { pollMs: 50 });
    return { origin, path, scope, db: database, store: artworkStore(database, artworkRoot),
      manifest, fake, close, loop };
  } catch (error) {
    await close();
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const family = process.argv[3];
  assert.ok(family === undefined || family === 'comparison' || family === 'flux-variant' || family === 'flux-control' || family === 'flux-kontext');
  const stack = await redesignPreview(Number(process.argv[2] ?? 0), undefined, family);
  console.log({ origin: stack.origin, pid: process.pid, path: stack.path });
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    clearInterval(timer);
    await stack.close();
  }
  const timer = setInterval(() => {
    if (existsSync(join(stack.path, 'stop'))) void close();
  }, 250);
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  await stack.loop.catch(async error => { await close(); throw error; });
}
