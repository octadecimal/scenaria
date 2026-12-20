import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { composite } from '../../scene/index.ts';
import { boundaryPlate } from '../boundary-plate.ts';
import { prepareLayer } from '../layers.ts';
import { lightingGuide } from '../lighting-plate.ts';
import { selectLayerWorkflow } from '../workflows.ts';

const dimensions = { width: 1152, height: 672 };
const { width, height } = dimensions;
const regions = [
  { x: 161, y: 67, width: 830, height: 538 },
  { x: 0, y: 268, width: 231, height: 404 },
  { x: 921, y: 268, width: 231, height: 404 },
];
const at = (x: number, y: number) => 4 * (x + width * y);

function landscape() {
  const sample = new Uint8Array(width * height * 4);
  const source = sample.slice();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = at(x, y);
      const sand = Math.min(1, Math.max(0, (y - 350) / 220));
      const light = 9 * Math.sin(x / 25 + y / 14) + 5 * Math.cos(x / 7 - y / 6);
      sample.set([48 + y / 6 + sand * 70 + light, 140 + y / 11 + light, 230 - sand * 115 + light, 255], i);
      const side = Math.min(x, width - x - 1);
      let color = sample.subarray(i, i + 4);
      if (Math.abs(side - 149 + y / 3) < 22) color = Uint8Array.of(87 + light, 49 + light, 23 + light, 255);
      if (y > 48 && y < 205 && side < 245 && (y + side / 3) % 37 < 12) color = Uint8Array.of(22, 115, 52, 255);
      if (x >= 578 && x < 583 && y >= 54 && y < 67) color = Uint8Array.of(244, 119, 18, 255);
      if (side >= 161 && y >= 67 && y < 605 && (side < 192 || y < 99 || y > 572)) color = Uint8Array.of(185, 68, 48, 255);
      if (Math.hypot(side - 95, y - 485) < 105) {
        color = Uint8Array.of(214 + light, 54 + (y - 380) / 3, 122 + light, 255);
      }
      source.set(color, i);
    }
  }
  return { source, sample };
}

// Fraction of near-identical pairs sixty pixels apart down each side.
// Also measure contrast across the cut leaves and the short top ornament.
function measure(data: Uint8Array) {
  function repeated(start: number, end: number) {
    let count = 0;
    for (let x = start; x < end; x++) {
      for (let y = 280; y < 450; y++) {
        const i = at(x, y), j = at(x, y + 60);
        if (Math.abs(data[i]! - data[j]!) + Math.abs(data[i + 1]! - data[j + 1]!)
          + Math.abs(data[i + 2]! - data[j + 2]!) <= 9) count++;
      }
    }
    return count / ((end - start) * 170);
  }
  function contrast(x: number, y: number, dx: number, dy: number, offset: number) {
    let peak = 0;
    for (let k = 0; k < 90; k++) {
      const i = at(x + dx * k, y + dy * k) + 2;
      peak = Math.max(peak, Math.abs(data[i]! - data[i + offset]!));
    }
    return peak;
  }
  return { left: repeated(1, 156), right: repeated(1000, 1150),
    horizontal: contrast(300, 100, 0, 1, 4 * width), vertical: contrast(580, 310, 0, 1, 4 * 8) };
}

test('short edges cannot streak into overlapping frame and corner removals on either axis', async () => {
  const { source, sample } = landscape();
  const proof = process.env.SCENERRA_PLATE_PROOF;
  async function run(version: string) {
    const job = await prepareLayer({ requestId: 'corners', seed: 37, workflow: { id: 'flux-plate', version },
      operation: { kind: 'inpaint', sourceId: 'source', dimensions, regions, prompt: 'Open landscape' } },
    'test', async () => ({ source }), new AbortController().signal);
    const guide = await sharp(job.upload.bytes).raw().toBuffer();
    const { result, provenance } = await job.finish(sample.slice());
    const plate = result.rgba;
    for (let i = 0; i < guide.length; i += 4) {
      if (guide[i + 3]) {
        for (let j = i; j < i + 4; j++) assert.equal(plate[j], source[j]);
      }
      guide[i + 3] = 255;
    }
    const rendered = composite(dimensions, [{ kind: 'background', elementId: 'plate', imageId: 'plate',
      transform: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }, opacity: 1, tint: '#ffffff', size: dimensions }],
    new Map([['plate', plate]]));
    assert.ok(Buffer.from(plate).equals(rendered));
    if (proof) {
      for (const [name, data] of Object.entries({ source, guide, sample, plate, rendered })) {
        console.log(version, name, measure(data));
        await sharp(data, { raw: { ...dimensions, channels: 4 } }).png().toFile(join(proof, version + '-' + name + '.png'));
      }
    }
    return { guide: measure(guide), plate: measure(plate), provenance };
  }
  const old = await run('v5');
  for (const data of [source, sample]) {
    const stats = measure(data);
    assert.ok(stats.left < 0.05 && stats.right < 0.05, JSON.stringify(stats));
  }
  assert.equal(old.provenance.processing, 'plate-v7');
  assert.ok(old.guide.left > 0.95 && old.guide.right > 0.95);
  assert.ok(old.plate.left > 0.65 && old.plate.right > 0.65);
  assert.ok(old.plate.horizontal > 40 && old.plate.vertical > 40, JSON.stringify(old.plate));
  const current = await run(selectLayerWorkflow('reconstruct').version);
  for (const stats of [current.guide, current.plate]) {
    assert.ok(stats.left < 0.05 && stats.right < 0.05, JSON.stringify(stats));
    assert.ok(stats.horizontal < 20 && stats.vertical < 20, JSON.stringify(stats));
  }
  assert.equal(current.provenance.processing, 'plate-v8');
  const settings = current.provenance.settings;
  assert.ok(settings && 'uncertainRegions' in settings);
  assert.deepEqual(settings.uncertainRegions, [0, 1, 2]);
});

test('an open union keeps supported trim, rejects a short lookalike and ignores the hidden colors', () => {
  const size = { width: 320, height: 192 };
  const boxes = [
    { x: 48, y: 24, width: 224, height: 144 },
    { x: 0, y: 80, width: 64, height: 112 },
    { x: 256, y: 80, width: 64, height: 112 },
  ];
  const index = (x: number, y: number) => 4 * (y * size.width + x);
  const source = new Uint8Array(4 * size.width * size.height).fill(255);
  for (let y = 0; y < size.height; y++) {
    for (let x = 0; x < size.width; x++) {
      // Sustained molding at x=20, repeated rails at y=45 and 57.
      // The matching-looking stub at x=34 lasts only twelve pixels.
      const trim = x === 20 || (x === 34 && y >= 68) || y === 45 || y === 57;
      source.fill(trim ? 160 : 80, index(x, y), index(x, y) + 3);
    }
  }
  const input = lightingGuide(source, size, boxes, true);
  const other = source.slice();
  for (const r of boxes) {
    for (let y = r.y; y < r.y + r.height; y++) other.fill(0, index(r.x, y), index(r.x + r.width, y));
  }
  const reversed = lightingGuide(other, size, boxes.toReversed(), true);
  assert.ok(Buffer.from(input.guide).equals(reversed.guide));
  const echo = Uint8Array.from(input.guide, (v, i) => i % 4 === 3 ? 255 : v);
  const output = boundaryPlate(input, echo, size, boxes);
  for (const data of [input.guide, output.pixels]) {
    assert.equal(data[index(20, 185)], 160);
    assert.ok(Math.abs(data[index(34, 185)]! - data[index(35, 185)]!) < 4);
    for (const y of [45, 57]) assert.equal(data[index(160, y)]! - data[index(160, y + 1)]!, 80);
  }
});
