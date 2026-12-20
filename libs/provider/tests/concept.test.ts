import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { json } from 'node:stream/consumers';
import test, { type TestContext } from 'node:test';
import sharp from 'sharp';
import { runOperation } from '../../../apps/worker/index.ts';
import { runTurn, type Handler } from '../../../apps/worker/runner.ts';
import { OperationInput } from '../../contracts/index.ts';
import { openDatabase } from '../../persistence/src/index.ts';
import { enqueue, getJob, queueMigrations } from '../../queue/index.ts';
import { syntheticImages } from '../../testing/index.ts';
import { createComfyProvider, selectConceptWorkflow } from '../index.ts';

const dimensions = { width: 320, height: 176 };
const pixels = syntheticImages().get('painting')!.slice(0, 320 * 176 * 4);
const png = await sharp(pixels, { raw: { ...dimensions, channels: 4 } }).removeAlpha().png().toBuffer();
const model = 'flux1-dev-fp8.safetensors';
const workflow = { id: 'flux-concept', version: 'v1' };
const input = OperationInput.parse({
  requestId: 'sample', workflow, seed: 73,
  operation: { kind: 'concept', dimensions, prompt: '  glass garden\n', instructions: 'Side lanterns', references: [] },
});
const { signal } = new AbortController();
const promptId = 'd83b2e11-396c-45c0-b919-a448e999aab9';
type Submission = {
  client_id: string;
  prompt: Record<string, { class_type: string; inputs: Record<string, unknown> }>;
};

async function endpoint(t: TestContext) {
  const requests: URL[] = [];
  const submitted = Promise.withResolvers<Submission>();
  const fake = {
    models: [model], image: png, status: 'success', missing: '', drop: false, redirect: false,
    pending: false, output: {}, otherClient: false, otherGraph: false, otherId: false,
    rejection: 0, chunked: false, wrongPromptId: false, offline: false, probeStatus: 200, viewStatus: 200, dropView: false,
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    requests.push(url);
    res.setHeader('Content-Type', 'application/json');
    if (url.pathname.startsWith('/object_info/')) {
      if (fake.offline) return req.socket.destroy();
      res.statusCode = fake.probeStatus;
      const name = url.pathname.split('/').at(-1)!;
      const required = { ckpt_name: [fake.models], sampler_name: [['euler']], scheduler: [['simple']] };
      res.end(JSON.stringify(name === fake.missing ? {} : { [name]: { input: { required } } }));
    } else if (url.pathname === '/prompt' && req.method === 'POST') {
      submitted.resolve(await json(req) as Submission);
      if (fake.drop) return req.socket.destroy();
      if (fake.rejection) {
        res.writeHead(fake.rejection).end(JSON.stringify({ error: { type: 'prompt_outputs_failed_validation' } }));
        return;
      }
      res.end(JSON.stringify({ prompt_id: fake.wrongPromptId ? '../other' : promptId, number: 2, node_errors: {} }));
    } else if (url.pathname === '/history/' + promptId) {
      const { client_id, prompt } = await submitted.promise;
      const filename = String(prompt['8']?.inputs.filename_prefix) + '_00001_.png';
      const image = { filename, type: 'output', subfolder: '', ...fake.output };
      const record = {
        prompt: [2, promptId, fake.otherGraph ? {} : prompt, { client_id: fake.otherClient ? 'other' : client_id }, ['8']],
        status: { completed: fake.status === 'success', status_str: fake.status },
        outputs: { '8': { images: [image] } },
      };
      res.end(JSON.stringify(fake.pending ? {} : { [fake.otherId ? 'other' : promptId]: record }));
    } else if (url.pathname === '/view') {
      if (fake.dropView) return req.socket.destroy();
      res.statusCode = fake.viewStatus;
      if (fake.redirect) res.writeHead(302, { Location: '/untrusted' });
      else res.setHeader('Content-Type', 'image/png');
      if (fake.chunked) res.write(png);
      res.end(fake.image);
    } else res.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  return { origin, fake, requests, submitted: submitted.promise, provider: createComfyProvider(origin) };
}

test('probes the pinned graph and model without dispatching work', async t => {
  const { provider, requests, fake } = await endpoint(t);
  assert.equal(await provider.probe?.({ ...workflow, version: 'v0' }), 'unknown_workflow');
  await assert.rejects(provider.probe(workflow, AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(requests.length, 0);
  assert.equal(await provider.probe(workflow), 'ready');
  assert.equal(await provider.available(workflow), true);
  fake.models = [];
  assert.equal(await provider.probe(workflow), 'missing_dependency');
  assert.equal(await provider.available(workflow), false);
  fake.models = [model];
  fake.missing = 'FluxGuidance';
  assert.equal(await provider.probe(workflow), 'missing_dependency');
  assert.equal(await provider.available(workflow), false);
  fake.probeStatus = 404;
  assert.equal(await provider.probe(workflow), 'offline');
  fake.probeStatus = 200;
  fake.offline = true;
  assert.equal(await provider.probe(workflow), 'offline');
  assert.equal(await provider.available(workflow), false);
  assert.ok(requests.every(url => url.pathname.startsWith('/object_info/')));
});

test('invalid recorded workflows and runtime choices cannot select the default or an upgrade', () => {
  const invalid = { name: 'ProviderError', kind: 'failed' };
  for (const version of ['', '../v1', 'v 1']) {
    assert.throws(() => selectConceptWorkflow({ ...workflow, version }, 'latest'), invalid);
  }
  assert.throws(() => selectConceptWorkflow(null as never), invalid);
  assert.throws(() => selectConceptWorkflow(workflow, 'automatic' as never), invalid);
});

test('a missing recorded version requires an explicit upgrade before dispatch', async t => {
  const { provider, requests } = await endpoint(t);
  const old = { ...workflow, version: 'v0' };
  assert.deepEqual(selectConceptWorkflow(), workflow);
  assert.deepEqual(selectConceptWorkflow(old), old);
  assert.equal(await provider.available(old), false);
  await assert.rejects(provider.run({ ...input, workflow: old }, signal), { kind: 'unavailable' });
  assert.equal(requests.length, 0);
  const upgraded = selectConceptWorkflow(old, 'latest');
  assert.deepEqual(upgraded, workflow);
  const rendered = await provider.runWithProvenance({ ...input, workflow: upgraded }, signal);
  assert.deepEqual(rendered.provenance.workflow, workflow);
  assert.equal(old.version, 'v0');
  assert.throws(() => selectConceptWorkflow({ ...old, id: 'other' }, 'latest'));
});

test('renders only the declared graph and returns original bytes, RGBA and separate provenance', async t => {
  const { provider, submitted, requests } = await endpoint(t);
  const { result, provenance, png: original } = await provider.runWithProvenance(input, signal);
  const { prompt, client_id } = await submitted;
  assert.deepEqual(Object.values(prompt).map(n => n.class_type), [
    'CheckpointLoaderSimple', 'CLIPTextEncode', 'FluxGuidance', 'CLIPTextEncode',
    'EmptySD3LatentImage', 'KSampler', 'VAEDecode', 'SaveImage',
  ]);
  assert.equal(prompt['2']!.inputs.text, '  glass garden\n\nSide lanterns');
  assert.equal(prompt['6']!.inputs.seed, 73);
  assert.equal(prompt['8']!.inputs.filename_prefix, 'scenerra_' + client_id);
  assert.equal(requests.at(-1)?.searchParams.get('filename'), 'scenerra_' + client_id + '_00001_.png');
  assert.deepEqual(Buffer.from(original), png);
  assert.deepEqual(result, {
    requestId: 'sample', provider: 'comfyui', model, workflow, dimensions, rgba: pixels, provenance, png: original,
  });
  assert.equal(requests.filter(url => url.pathname === '/prompt').length, 1);
  assert.deepEqual(provenance, {
    requestId: 'sample', provider: 'comfyui', model, workflow, dimensions, seed: 73,
    prompt: '  glass garden\n', instructions: 'Side lanterns', references: [],
    settings: { steps: 20, guidance: 3.5, cfg: 1, sampler: 'euler', scheduler: 'simple', denoise: 1 },
  });
});

test('the worker receives the generated seed, settings and original PNG from a single submission', async t => {
  const { provider, submitted, requests } = await endpoint(t);
  const result = await runOperation(provider, { ...input, seed: undefined }, signal);
  const sampler = (await submitted).prompt['6']!.inputs;
  assert.ok(Number.isSafeInteger(sampler.seed));
  assert.equal(result.provenance?.seed, sampler.seed);
  assert.equal(result.provenance?.settings.steps, sampler.steps);
  assert.equal(result.provenance?.instructions, 'Side lanterns');
  assert.deepEqual(result.rgba, pixels);
  assert.deepEqual(result.png, png);
  assert.equal(requests.filter(url => url.pathname === '/prompt').length, 1);
});

test('negative zero is recorded as the same zero seed sent over JSON', async t => {
  const { provider, submitted } = await endpoint(t);
  const result = await runOperation(provider, { ...input, seed: -0 }, signal);
  assert.equal((await submitted).prompt['6']!.inputs.seed, 0);
  assert.equal(result.provenance?.seed, 0);
});

test('rejects graph, path and address injection, unsupported references and invalid sizes locally', async t => {
  const { provider, requests } = await endpoint(t);
  for (const extra of [{ graph: {} }, { endpoint: 'https://example.org' }, { filename: 'private.png' },
    { references: ['art'] }, { dimensions: { width: 17, height: 64 } },
    { dimensions: { width: 4096, height: 4096 } }]) {
    await assert.rejects(provider.run({ ...input, operation: { ...input.operation, ...extra } }, signal));
  }
  await assert.rejects(provider.run(input, AbortSignal.abort()), { name: 'AbortError' });
  assert.equal(requests.length, 0);
});

test('never fetches a different job, graph, client, file or failed result', async t => {
  for (const change of [{ otherId: true }, { otherGraph: true }, { otherClient: true }, { wrongPromptId: true },
    { output: { subfolder: '..' } }, { output: { filename: 'unrelated_00001_.png' } },
    { output: { type: 'input' } }, { status: 'error' }]) {
    const { fake, provider, requests } = await endpoint(t);
    Object.assign(fake, change);
    await assert.rejects(provider.run(input, signal), { name: 'ProviderError' });
    assert.equal(requests.some(url => url.pathname === '/view'), false);
  }
});

test('rejects redirects, oversized bodies, malformed data, wrong formats and different dimensions', async t => {
  for (const change of [{ redirect: true }, { viewStatus: 404 },
    { image: Buffer.alloc(9 * 1024 * 1024) },
    { image: Buffer.alloc(9 * 1024 * 1024), chunked: true },
    { image: png.subarray(0, 80) }, { image: await sharp(png).jpeg().toBuffer() },
    { image: await sharp(png).resize(16, 16).png().toBuffer() }]) {
    const { fake, provider, requests } = await endpoint(t);
    Object.assign(fake, change);
    await assert.rejects(provider.run(input, signal), { kind: 'failed' });
    assert.equal(requests.at(-1)?.pathname, '/view');
  }
});

test('a transient output download error interrupts the attempt', async t => {
  for (const viewStatus of [408, 429, 500, 503, 504]) {
    const { provider, fake, requests } = await endpoint(t);
    fake.viewStatus = viewStatus;
    await assert.rejects(provider.run(input, signal), { kind: 'interrupted' });
    assert.equal(requests.at(-1)?.pathname, '/view');
  }
});

test('the queue never resubmits a completed generation after a gateway timeout fetching its PNG', async t => {
  const { provider, fake, requests } = await endpoint(t);
  fake.viewStatus = 504;
  const root = mkdtempDisposableSync(join(tmpdir(), 'scenerra-download-'));
  const db = openDatabase(join(root.path, 'queue.sqlite'));
  t.after(() => { db.close(); root.remove(); });
  db.migrate(queueMigrations);
  const job = db.write(tx => enqueue(tx, 'project', 'concept', {}));
  const handler: Handler = {
    input: () => ({ workflow, operation: input.operation }),
    async prepare() { throw new Error('Unexpected result'); },
    canPublish: () => false,
    publish() { throw new Error('Unexpected publication'); },
  };
  assert.equal(await runTurn(db, provider, handler), true);
  assert.equal(await runTurn(db, provider, handler), false);
  assert.equal(requests.filter(url => url.pathname === '/prompt').length, 1);
  assert.equal(requests.at(-1)?.pathname, '/view');
  const saved = db.read(tx => getJob(tx, 'project', job.id));
  assert.equal(saved?.state, 'interrupted');
  assert.equal(saved.retries, 0);
});

test('a lost view reply remains interrupted even after the workflow completed', async t => {
  const { provider, fake, requests } = await endpoint(t);
  fake.dropView = true;
  await assert.rejects(provider.run(input, signal), { kind: 'interrupted' });
  assert.equal(requests.at(-1)?.pathname, '/view');
});

test('distinguishes a rejected workflow from an uncertain server failure without leaking the reply', async t => {
  for (const rejection of [400, 503]) {
    const { provider, requests, fake } = await endpoint(t);
    fake.rejection = rejection;
    await assert.rejects(provider.run(input, signal), { kind: rejection === 400 ? 'failed' : 'interrupted' });
    assert.deepEqual(requests.map(url => url.pathname), ['/prompt']);
  }
});

test('lost replies and timeouts interrupt once, and cancellation never drains a shared queue', async t => {
  for (const mode of ['lost', 'timeout', 'abort']) {
    const { fake, origin, requests, submitted } = await endpoint(t);
    fake.drop = mode === 'lost';
    fake.pending = true;
    const controller = new AbortController();
    const provider = createComfyProvider(origin, { timeoutMs: mode === 'timeout' ? 500 : 5000 });
    const check = assert.rejects(provider.run(input, controller.signal),
      mode === 'abort' ? { name: 'AbortError' } : { kind: 'interrupted' });
    if (mode === 'abort') {
      await submitted;
      controller.abort();
    }
    await check;
    assert.deepEqual(requests.filter(url => !url.pathname.startsWith('/history/')).map(url => url.pathname), ['/prompt']);
  }
});
