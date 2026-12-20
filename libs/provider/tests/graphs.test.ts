import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { prepareLayer } from '../layers.ts';
import { prepareUploadedLayer } from './upload.ts';
import { selectLayerWorkflow } from '../index.ts';

const dimensions = { width: 128, height: 128 };
const region = { x: 0, y: 0, ...dimensions };
const source = new Uint8Array(128 * 128 * 4).fill(255);
const prior = { sourceId: 'art', maskId: 'old', region, alpha: new Uint8Array(128 * 128) };
const resolve = async () => ({ source, prior });
const common = { sourceId: 'art', dimensions };
const node = (class_type: string, inputs: object) => ({ class_type, inputs });
const load = node('LoadImage', { image: 'proof.png' });
const save = (id: string) => node('SaveImage', { images: [id, 0], filename_prefix: 'proof' });
const segment = (id: string) => node('BiRefNetRMBG', {
  image: [id, 0], model: 'BiRefNet-general', mask_blur: 0, mask_offset: 0,
  invert_output: false, refine_foreground: false, background: 'Alpha',
});

async function graph(id: string, operation: object) {
  const input = { requestId: 'sample', seed: 29, workflow: { id, version: 'v1' }, operation };
  return (await prepareLayer(input, 'proof', resolve, new AbortController().signal)).graph;
}

test('v1 segmentation and refinement preserve coverage polarity throughout the graph', async () => {
  assert.deepEqual(await graph('biref-cut', { ...common, kind: 'extract', region }), {
    1: load, 2: segment('1'), 7: node('MaskToImage', { mask: ['2', 1] }), 8: save('7'),
  });
  const marks = [{ mode: 'keep', radius: 2, points: [{ x: 6, y: 7 }] }];
  assert.deepEqual(await graph('guided-mask', { ...common, kind: 'refine', maskId: 'old', marks }), {
    1: load,
    2: node('ImageToMask', { image: ['1', 0], channel: 'red' }),
    3: node('ImageToMask', { image: ['1', 0], channel: 'green' }),
    4: node('ImageToMask', { image: ['1', 0], channel: 'blue' }),
    5: node('MaskComposite', { destination: ['2', 0], source: ['3', 0], x: 0, y: 0, operation: 'add' }),
    6: node('MaskComposite', { destination: ['5', 0], source: ['4', 0], x: 0, y: 0, operation: 'subtract' }),
    7: node('MaskToImage', { mask: ['6', 0] }), 8: save('7'),
  });
});

test('v1 reference graphs pin the mask connection, sampler and output alpha', async () => {
  const flux = {
    1: node('CheckpointLoaderSimple', { ckpt_name: 'flux1-dev-fp8.safetensors' }),
    2: node('CLIPTextEncode', { clip: ['1', 1], text: 'sunrise' }),
    3: node('FluxGuidance', { conditioning: ['2', 0], guidance: 3.5 }),
    4: node('CLIPTextEncode', { clip: ['1', 1], text: '' }),
    5: node('VAEEncode', { pixels: ['9', 0], vae: ['1', 2] }),
    7: node('VAEDecode', { samples: ['6', 0], vae: ['1', 2] }),
    9: load,
  };
  const sampler = (id: string, denoise: number) => node('KSampler', {
    model: ['1', 0], positive: ['3', 0], negative: ['4', 0], latent_image: [id, 0],
    seed: 29, steps: 20, cfg: 1, sampler_name: 'euler', scheduler: 'simple', denoise,
  });
  const plate = { ...common, kind: 'inpaint', regions: [region], prompt: 'sunrise' };
  assert.deepEqual(await graph('flux-plate', plate), {
    ...flux, 6: sampler('10', 0.48), 8: save('7'),
    10: node('SetLatentNoiseMask', { samples: ['5', 0], mask: ['9', 1] }),
  });
  assert.deepEqual(await graph('flux-empty', plate), { ...flux, 6: sampler('5', 0.78), 8: save('7') });
  assert.deepEqual(await graph('flux-variant', { ...common, region, kind: 'regenerate', prompt: 'sunrise' }), {
    ...flux, 6: sampler('5', 0.68), 8: save('12'), 10: segment('7'),
    11: node('InvertMask', { mask: ['10', 1] }),
    12: node('JoinImageWithAlpha', { image: ['7', 0], alpha: ['11', 0] }),
  });
});

test('full generation remains independent while recorded reconstruction stays pinned', () => {
  assert.deepEqual(selectLayerWorkflow('inpaint'), { id: 'flux-empty', version: 'v2' });
  for (const version of ['v0', 'v5']) {
    const recorded = { id: 'flux-plate', version };
    assert.deepEqual(selectLayerWorkflow('inpaint', recorded), recorded);
    assert.deepEqual(selectLayerWorkflow('inpaint', recorded, 'latest'), { id: 'flux-plate', version: 'v6' });
  }
  assert.equal(selectLayerWorkflow('reconstruct').id, 'flux-plate');
});

test('v1 and v2 keep their original graph wiring and local processing', async () => {
  const cases = [
    { kind: 'inpaint', id: 'flux-empty', versions: ['plate-v2', 'plate-v4'],
      operation: { ...common, kind: 'inpaint', prompt: 'deck', regions: [region] } },
    { kind: 'extract', id: 'biref-cut', versions: ['cutout-v1', 'cutout-v3'],
      operation: { ...common, kind: 'extract', region } },
    { kind: 'reconstruct', id: 'flux-plate', versions: ['plate-v2', 'plate-v3'],
      operation: { ...common, kind: 'inpaint', prompt: 'deck', regions: [region] } },
    { kind: 'refine', id: 'guided-mask', versions: ['cutout-v1', 'cutout-v2'],
      operation: { ...common, kind: 'refine', maskId: 'old',
        marks: [{ mode: 'keep', radius: 0.4, points: [{ x: 10.5, y: 10.5 }] }] } },
  ] as const;
  for (const { kind, id, versions, operation } of cases) {
    const v1 = { id, version: 'v1' };
    const v2 = { id, version: 'v2' };
    assert.deepEqual(selectLayerWorkflow(kind, v1), v1);
    assert.deepEqual(selectLayerWorkflow(kind, v2), v2);
    if (kind === 'refine') assert.deepEqual(selectLayerWorkflow(kind, v1, 'latest'), v2);
    for (const [i, workflow] of [v1, v2].entries()) {
      const job = await prepareLayer({ requestId: 'sample', workflow, operation, seed: 29 }, 'proof',
        resolve, new AbortController().signal);
      assert.deepEqual(job.graph, await graph(id, operation));
      const { result, provenance } = await job.finish(source.slice());
      assert.deepEqual(result.workflow, workflow);
      assert.equal(provenance.processing, versions[i]);
      if ('lighting' in provenance) assert.equal(provenance.lighting, 'silhouette-v1');
    }
  }
});

test('v1 and v2 variant replays keep their original input colors, prompts and samplers', async () => {
  const old = { id: 'flux-variant', version: 'v1' };
  const current = { ...old, version: 'v2' };
  assert.deepEqual(selectLayerWorkflow('regenerate', old), old);
  assert.deepEqual(selectLayerWorkflow('regenerate', current), current);
  assert.deepEqual(selectLayerWorkflow('regenerate', old, 'latest'), { ...old, version: 'v4' });
  const prompt = 'Indigo vase on a square plinth';
  const operation = { ...common, kind: 'regenerate', region, prompt };
  const painting = source.slice();
  for (let i = 0; i < painting.length; i += 4) painting.set([230, 80, 45], i);
  for (const workflow of [old, current]) {
    const job = await prepareUploadedLayer({ requestId: 'sample', workflow, operation, seed: 29 }, 'proof',
      async () => ({ source: painting }), new AbortController().signal);
    const rgb = await sharp(job.upload.bytes).removeAlpha().raw().toBuffer();
    const legacy = workflow === old;
    const reference = await graph(old.id, operation);
    if (!legacy) {
      reference['3']!.inputs.guidance = 4;
      reference['6']!.inputs.denoise = 0.74;
    }
    assert.deepEqual(job.graph, reference);
    if (legacy) assert.deepEqual([...rgb.subarray(0, 3)], [230, 80, 45]);
    else assert.ok(rgb[0]! - rgb[2]! > 0 && rgb[0]! - rgb[2]! < 60);
    const { provenance } = await job.finish(new Uint8Array(job.size.width * job.size.height * 4).fill(255));
    assert.equal(provenance.processing, legacy ? 'cutout-v1' : 'cutout-v4');
    assert.deepEqual(provenance.operation, operation);
    assert.deepEqual(provenance.settings, {
      steps: 20, cfg: 1, sampler: 'euler', scheduler: 'simple',
      ...(legacy ? { denoise: 0.68, guidance: 3.5 } : { denoise: 0.74, guidance: 4, referenceSaturation: 0.25 }),
    });
    assert.equal(provenance.seed, 29);
  }
});
