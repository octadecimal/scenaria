import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import sharp from 'sharp';
import { assessFrame } from '../../assessment/index.ts';
import { OperationInput, OperationResult } from '../../contracts/index.ts';
import { createComfyProvider, selectLayerWorkflow, selectRepairWorkflow } from '../index.ts';
import { endpoint } from './endpoint.ts';

const model = 'flux1-dev-fp8.safetensors';
const dimensions = { width: 64, height: 48 };
const region = { x: 11, y: 13, width: 24, height: 16 };
const opening = { x: 20, y: 19, width: 6, height: 4 };
const scene = { sourceId: 'approved-concept', dimensions };
const signal = new AbortController().signal;
const scenery = OperationInput.parse({
  requestId: 'new-scenery', seed: 31, workflow: { id: 'flux-scenery', version: 'v1' },
  operation: { ...scene, kind: 'inpaint', regions: [region], prompt: 'Empty cove, unobstructed dock, teal moonlight' },
});
const artwork = OperationInput.parse({
  requestId: 'new-artwork', seed: 32, workflow: { id: 'flux-artwork', version: 'v1' },
  operation: { ...scene, kind: 'regenerate', region, prompt: 'One isolated brass lantern on plain gray' },
});

function pixels(size: typeof dimensions, rgb: number, alpha = 255) {
  const rgba = new Uint8Array(size.width * size.height * 4);
  for (let offset = 0; offset < rgba.length; offset += 4) rgba.set([rgb, rgb + 1, rgb + 2, alpha], offset);
  return rgba;
}

const encode = (rgba: Uint8Array, size: typeof dimensions) => sharp(rgba, { raw: { ...size, channels: 4 } }).png().toBuffer();
const settings = { steps: 20, guidance: 3.5, cfg: 1, sampler: 'euler', scheduler: 'simple', denoise: 1 };

test('explicit plate-first workflows retain their IDs while repair and saved jobs retain their versions', () => {
  assert.deepEqual(selectLayerWorkflow('inpaint', scenery.workflow), scenery.workflow);
  assert.deepEqual(selectLayerWorkflow('regenerate', artwork.workflow, 'latest'), artwork.workflow);
  assert.throws(() => selectLayerWorkflow('reconstruct', scenery.workflow), { kind: 'failed' });
  assert.throws(() => selectLayerWorkflow('inpaint', artwork.workflow), { kind: 'failed' });
  assert.deepEqual(selectLayerWorkflow('inpaint'), { id: 'flux-empty', version: 'v2' });
  assert.deepEqual(selectLayerWorkflow('reconstruct'), { id: 'flux-plate', version: 'v6' });
  assert.deepEqual(selectLayerWorkflow('regenerate'), { id: 'flux-variant', version: 'v4' });
  assert.deepEqual(selectRepairWorkflow(), { id: 'flux-variant', version: 'v1' });
});

async function generate(t: TestContext, request: OperationInput,
  png: Buffer, concept: Uint8Array, render: typeof dimensions, frameOpening?: typeof opening) {
  const { origin, submitted, requests } = await endpoint(t, png, model);
  let resolutions = 0;
  const provider = createComfyProvider(origin, { resolve: async (operation, cancellation) => {
    assert.deepEqual(operation, request.operation);
    assert.equal(cancellation, signal);
    resolutions++;
    return { source: concept, ...(frameOpening && { opening: frameOpening }) };
  } });
  const result = await provider.run(request, signal);
  assert.equal(resolutions, 1);
  assert.ok(requests.every(({ pathname }) => !['/upload/image', '/object_info/LoadImage'].includes(pathname)));
  const { prompt: graph } = await submitted;
  assert.ok(Object.values(graph).every(node =>
    !['LoadImage', 'VAEEncode', 'SetLatentNoiseMask'].includes(node.class_type)));
  assert.deepEqual(graph['5'], { class_type: 'EmptySD3LatentImage', inputs: { ...render, batch_size: 1 } });
  assert.deepEqual(graph['6']?.inputs.latent_image, ['5', 0]);
  assert.equal(graph['6']?.inputs.denoise, 1);
  assert.equal(graph['6']?.inputs.seed, request.seed);
  assert.ok(graph['2'] && 'prompt' in request.operation);
  assert.equal(graph['2'].inputs.text, request.operation.prompt);
  assert.deepEqual(OperationResult.parse(result), result);
  const layer = result.layer!;
  assert.deepEqual(layer.operation, request.operation);
  assert.deepEqual(result.workflow, request.workflow);
  assert.equal(layer.seed, request.seed);
  assert.deepEqual(layer.settings, settings);
  assert.deepEqual(layer.original, png);
  assert.equal(OperationResult.safeParse({ ...result, layer: { ...layer, conditioningImage: 'invalid' } }).success, false);
  graph['8']!.inputs.filename_prefix = 'normalized';
  return { graph, result, layer };
}

test('full-size scenery is identical across different concept rasters and preserves the approved regions as evidence', async t => {
  const rgba = pixels(dimensions, 49);
  const png = await encode(rgba, dimensions);
  const first = await generate(t, scenery, png, pixels(dimensions, 1), dimensions, opening);
  const second = await generate(t, scenery, png, pixels(dimensions, 200), dimensions, opening);
  assert.deepEqual(first, second);
  assert.deepEqual(first.result.dimensions, dimensions);
  assert.deepEqual(first.result.rgba, rgba);
  assert.deepEqual(first.graph['8']?.inputs.images, ['7', 0]);
  assert.deepEqual(Object.keys(first.graph), ['1', '2', '3', '4', '5', '6', '7', '8']);
  assert.equal(first.layer.variant, undefined);
  assert.equal(first.layer.opening, undefined);
});

for (const frame of [false, true]) {
  test('independent ' + (frame ? 'frame' : 'prop') + ' registers generated RGB and coverage to the approved crop', async t => {
    const request = frame ? OperationInput.parse({ ...artwork,
      operation: { ...artwork.operation, prompt: 'One brass rectangular frame with an open center, plain gray background' },
    }) : artwork;
    const render = { width: 768, height: 512 };
    const rgba = pixels(render, 74, 0);
    for (let y = 96; y < 416; y++) {
      for (let x = 96; x < 672; x++) rgba[(y * render.width + x) * 4 + 3] = x < 192 ? 128 : 255;
    }
    const png = await encode(rgba, render);
    const first = await generate(t, request, png, pixels(dimensions, 1), render, frame ? opening : undefined);
    const second = await generate(t, request, png, pixels(dimensions, 200), render, frame ? opening : undefined);
    assert.deepEqual(first, second);
    const { graph, result, layer } = first;
    assert.equal(graph['10']?.class_type, 'BiRefNetRMBG');
    assert.deepEqual(graph['10']?.inputs.image, ['7', 0]);
    assert.deepEqual(graph['12']?.inputs, { image: ['7', 0], alpha: ['11', 0] });
    assert.deepEqual(graph['8']?.inputs.images, ['12', 0]);
    assert.deepEqual(Object.keys(graph), ['1', '2', '3', '4', '5', '6', '7', '8', '10', '11', '12']);
    const output = { width: region.width, height: region.height };
    const { crop, unmasked, alpha, effects } = layer.variant!;
    assert.deepEqual(layer.render, render);
    assert.equal(layer.segmenter, 'BiRefNet-general');
    assert.deepEqual(crop, { source: dimensions, region, output });
    assert.deepEqual(result.dimensions, output);
    assert.deepEqual(unmasked, Buffer.from(pixels(output, 74)));
    assert.deepEqual(result.rgba.filter((_, index) => index % 4 === 3), new Uint8Array(alpha));
    assert.equal(alpha[0], 0);
    assert.equal(alpha[8 * output.width + 4], 128);
    if (frame) {
      assert.deepEqual(layer.opening, opening);
      for (let y = opening.y; y < opening.y + opening.height; y++) {
        for (let x = opening.x; x < opening.x + opening.width; x++) {
          assert.equal(alpha[(y - region.y) * output.width + x - region.x], 0);
        }
      }
      assert.equal(alpha[8 * output.width + 8], 255);
      assert.equal(effects, undefined);
      const grid = { opening, columns: 3, rows: 2, symbols: Array<string>(6).fill('bell') };
      assert.ok(assessFrame({ crop, frame: result, grid }).findings.every(finding => finding.category !== 'blocked-cell'));
    } else {
      assert.equal(alpha[8 * output.width + 10], 255);
      assert.ok(effects);
      assert.ok(effects.shadow.some(Boolean));
      assert.ok(effects.glow.some(Boolean));
    }
  });
}

test('independent generation still requires resolver validation and installed workflow dependencies', async t => {
  const png = await encode(pixels(dimensions, 49), dimensions);
  const { origin, fake, requests } = await endpoint(t, png, model);
  const provider = createComfyProvider(origin, { resolve: async () => ({ source: pixels(dimensions, 1) }) });
  const denied = createComfyProvider(origin, { resolve: async () => ({ source: pixels(dimensions, 1).subarray(4) }) });
  await assert.rejects(denied.run(scenery, signal), { kind: 'failed', message: 'Expected an opaque source' });
  await assert.rejects(createComfyProvider(origin).run(artwork, signal), { kind: 'failed' });
  assert.deepEqual(requests, []);
  fake.weights = false;
  assert.equal(await provider.probe(scenery.workflow), 'ready');
  assert.equal(await provider.probe(artwork.workflow), 'missing_dependency');
  fake.weights = true;
  assert.equal(await provider.probe(artwork.workflow), 'ready');
  fake.missing = 'EmptySD3LatentImage';
  assert.equal(await provider.probe(scenery.workflow), 'missing_dependency');
  assert.equal(await provider.probe(artwork.workflow), 'missing_dependency');
  assert.equal(await provider.probe({ ...scenery.workflow, version: 'v0' }), 'unknown_workflow');
  assert.ok(requests.every(({ pathname }) => !['/upload/image', '/prompt'].includes(pathname)));
});

test('rejects a scenery response of the wrong size and an artwork opening outside its registered crop', async t => {
  const png = await encode(pixels({ width: 32, height: 32 }, 49), { width: 32, height: 32 });
  const { origin, requests } = await endpoint(t, png, model);
  const provider = createComfyProvider(origin, { resolve: async () => ({
    source: pixels(dimensions, 1), opening: { ...opening, x: region.x - 1 },
  }) });
  await assert.rejects(provider.run(artwork, signal), { kind: 'failed', message: 'Opening must fit inside the crop' });
  assert.deepEqual(requests, []);
  await assert.rejects(provider.run(scenery, signal), { kind: 'failed', message: 'Unexpected workflow format or dimensions' });
});
