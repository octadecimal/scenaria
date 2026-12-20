import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import type { Region } from '../../contracts/index.ts';
import { prepareLayer } from '../layers.ts';

const dimensions = { width: 576, height: 336 };
const { width, height } = dimensions;
const regions = [
  { x: 182, y: 38, width: 212, height: 261 },
  { x: 0, y: 126, width: 145, height: 190 },
  { x: 455, y: 164, width: 88, height: 149 },
];
const offset = (x: number, y: number) => 4 * (y * width + x);
function surface() {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const light = 30 + 40 * x / width + 14 * y / height;
      const molding = [264, 269, 273].includes(y) ? -18 : [266, 271, 292].includes(y) ? 10 : 0;
      const level = light + molding + (y >= 297 ? 34 : 0);
      pixels.set([level * 0.7, level, level + 27, 255], offset(x, y));
    }
  }
  return pixels;
}

function prepare(source: Uint8Array, version: string, boxes: Region[] = regions) {
  return prepareLayer({ requestId: 'fill', seed: 37, workflow: { id: 'flux-plate', version },
    operation: { kind: 'inpaint', sourceId: 'source', dimensions, regions: boxes, prompt: 'Empty room' } },
  'test', async () => ({ source }), new AbortController().signal);
}

test('a side crop reaching the canvas edge keeps the baseboard and the floor under uneven lighting', async () => {
  const truth = surface();
  const source = truth.slice();
  for (const r of regions) {
    for (let y = r.y; y < r.y + r.height; y++) source.fill(218, offset(r.x, y), offset(r.x + r.width, y));
  }
  for (let i = 3; i < source.length; i += 4) source[i] = 255;
  async function echo(version: string) {
    const job = await prepare(source, version);
    const sample = await sharp(job.upload.bytes).raw().toBuffer();
    for (let i = 3; i < sample.length; i += 4) sample[i] = 255;
    return (await job.finish(sample)).result.rgba;
  }
  const old = await echo('v4');
  const current = await echo('v5');
  const proof = process.env.SCENERRA_PLATE_PROOF;
  if (proof) {
    for (const [name, data] of Object.entries({ truth, source, old, current })) {
      await sharp(data, { raw: { ...dimensions, channels: 4 } }).png().toFile(join(proof, name + '.png'));
    }
  }
  for (const r of regions) {
    let contrast = 0, previous = 0, peak = 0;
    for (let x = r.x; x < r.x + r.width; x++) {
      previous += old[offset(x, 263) + 1]! - old[offset(x, 264) + 1]!;
      contrast += current[offset(x, 263) + 1]! - current[offset(x, 264) + 1]!;
      for (let y = 250; y < 305; y++) {
        const i = offset(x, y) + 1;
        const step = current[i]! - current[i - width * 4]!;
        peak = Math.max(peak, Math.abs(step - (truth[i]! - truth[i - width * 4]!)));
      }
    }
    if (r.x === 0) assert.ok(previous / r.width < 8);
    if (proof) console.log(r.x, previous / r.width, contrast / r.width, peak);
    assert.ok(contrast / r.width > 16 && peak < 5, JSON.stringify({ r, contrast: contrast / r.width, peak }));
  }
});

test('overlapping removals keep exact exterior, hide all source RGB and preserve sampler holes', async () => {
  const boxes = [...regions, { x: 121, y: 143, width: 101, height: 94 }];
  const source = surface();
  const other = source.slice();
  const hidden = new Uint8Array(width * height);
  for (const r of boxes) {
    for (let y = r.y; y < r.y + r.height; y++) {
      hidden.fill(1, y * width + r.x, y * width + r.x + r.width);
      for (let x = r.x; x < r.x + r.width; x++) other.set([250, 14, 110, 255], offset(x, y));
    }
  }
  const job = await prepare(source, 'v5', boxes);
  assert.deepEqual(job.upload.bytes, (await prepare(other, 'v5', boxes.toReversed())).upload.bytes);
  assert.notDeepEqual(job.upload.bytes, (await prepare(source, 'v4', boxes)).upload.bytes);
  const guide = await sharp(job.upload.bytes).raw().toBuffer();
  const sample = new Uint8Array(source.length).fill(255);
  sample[offset(134, 194) + 3] = 0;
  const { result, provenance } = await job.finish(sample);
  assert.equal(provenance.processing, 'plate-v7');
  assert.equal(result.rgba[offset(134, 194) + 3], 0);
  for (let i = 0; i < hidden.length; i++) {
    assert.equal(guide[i * 4 + 3], hidden[i] ? 0 : 255);
    if (hidden[i]) continue;
    for (let k = i * 4; k < i * 4 + 4; k++) assert.equal(result.rgba[k], source[k]);
  }
});

test('parallel lines cannot pull a narrow donor into the interior', async () => {
  const source = surface();
  const boxes = [regions[0]!, { ...regions[1]!, width: 180 }];
  for (let y = 0; y < height; y++) source.fill(255, offset(180, y), offset(182, y));
  assert.deepEqual((await prepare(source, 'v5', boxes)).upload.bytes, (await prepare(source, 'v4', boxes)).upload.bytes);
});
