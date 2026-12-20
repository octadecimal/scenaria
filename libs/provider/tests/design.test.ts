import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { designGuide } from '../design.ts';
import { prepareLayer } from '../layers.ts';
import { selectLayerWorkflow } from '../workflows.ts';

const region = { x: 7, y: 11, width: 128, height: 96 };
const dimensions = { width: 152, height: 120 };
const prompt = 'Redesign the instrument with two separate adjustment wheels and a ribbed casing.';
const operation = { kind: 'regenerate', prompt, dimensions, region, sourceId: 'painting' };
const signal = new AbortController().signal;
const reference = { sourceId: 'painting', maskId: 'selected', region };
const prior = { ...reference, alpha: new Uint8Array(region.width * region.height) };

function scene(background: number) {
  const data = Buffer.alloc(dimensions.width * dimensions.height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([background, background, background, 255], i);
  for (let y = 0; y < region.height; y++) for (let x = 0; x < region.width; x++) {
    const tube = x >= 16 && x < 112 && Math.abs(y - (70 - x / 2)) < 5;
    const stand = x >= 60 && x < 68 && y >= 38 && y < 80;
    const foot = x >= 40 && x < 88 && y >= 80 && y < 88;
    if (tube || stand || foot) {
      prior.alpha[y * region.width + x] = 255;
      data.set([48, 48, 48, 255], 4 * ((y + region.y) * dimensions.width + x + region.x));
    }
  }
  return data;
}

const prepare = (source: Buffer, workflow = selectLayerWorkflow('regenerate'), mask = prior) =>
  prepareLayer({ requestId: 'design', seed: 42, workflow, operation }, 'proof',
    async () => ({ source, prior: mask }), signal);

test('selected coverage isolates the raised instrument and foot from scenery at higher resolution', async () => {
  const a = scene(0), b = scene(255);
  const old = { id: 'flux-variant', version: 'v2' };
  const oldA = await prepare(a, old), oldB = await prepare(b, old);
  const first = await prepare(a), second = await prepare(b);
  const decode = (bytes: Uint8Array) => sharp(bytes).greyscale().raw().toBuffer();
  const delta = (left: Buffer, right: Buffer) => left.reduce((n, v, i) => n + Number(v !== right[i]), 0);
  const before = delta(await decode(oldA.upload.bytes), await decode(oldB.upload.bytes));
  const pixels = await decode(first.upload.bytes);
  const after = delta(pixels, await decode(second.upload.bytes));
  assert.ok(before > oldA.size.width * oldA.size.height * .75);
  assert.equal(after, 0);
  assert.deepEqual(first.size, { width: 768, height: 576 });
  assert.deepEqual(first.workflow, { id: 'flux-variant', version: 'v3' });
  const dark = (x: number, y: number) => pixels[(y * 6 + 3) * 768 + x * 6 + 3]! < 120;
  const center = (x: number) => {
    const rows = Array.from({length: 96}, (_, y) => y).filter(y => dark(x, y));
    return (rows[0]! + rows.at(-1)!) / 2;
  };
  const slope = (center(104) - center(24)) / 80;
  const footWidth = Array.from({ length: region.width }, (_, x) => x).filter(x => dark(x, 87)).length;
  assert.equal(slope, -.5);
  assert.equal(footWidth, 48);
  assert.deepEqual([dark(39, 87), dark(40, 87), dark(87, 87), dark(88, 87), dark(64, 88)],
    [false, true, true, false, false]);
  const positive = String(first.graph['2']!.inputs.text);
  assert.ok(positive.startsWith(prompt + '\n'));
  assert.match(positive, /angle/);
  assert.match(positive, /base/);
  assert.equal(first.graph['4']!.inputs.text, '');
  const { provenance } = await first.finish(Buffer.alloc(768 * 576 * 4, 255));
  assert.deepEqual(provenance.operation, operation);
  assert.ok(provenance.settings && 'positivePrompt' in provenance.settings);
  assert.equal(provenance.settings.positivePrompt, positive);
  assert.equal(provenance.settings.referenceMaskId, prior.maskId);
  assert.equal(provenance.seed, 42);
  assert.deepEqual(first.graph, second.graph);
  console.log({ before, after, slope, footWidth, render: first.size });
});

test('soft edges blend once against a contrasting neutral without modifying the source', () => {
  const region = { x: 0, y: 0, width: 3, height: 1 };
  const source = Buffer.from([255, 255, 255, 255, 192, 128, 64, 255, 0, 0, 0, 255]);
  const { pixels, backdrop } = designGuide(source, reference.sourceId, region,
    { ...reference, region, alpha: Buffer.of(255, 128, 0) });
  assert.equal(backdrop, 64);
  assert.deepEqual([...pixels], [255, 255, 255, 255, 128, 96, 64, 255, 64, 64, 64, 255]);
  assert.equal(source[8], 0);
});

test('v3 requires matching nonempty registered coverage', async () => {
  const source = scene(100);
  for (const bad of [{ sourceId: 'other' }, { region: { ...region, x: 4 } },
    { alpha: Buffer.alloc(prior.alpha.length) }, { alpha: Buffer.of(255) }]) {
    await assert.rejects(prepare(source, undefined, { ...prior, ...bad }), { kind: 'failed' });
  }
  await assert.rejects(prepareLayer({ requestId: 'bad', workflow: selectLayerWorkflow('regenerate'), operation },
    'bad', async () => ({ source }), signal), { kind: 'failed' });
});
