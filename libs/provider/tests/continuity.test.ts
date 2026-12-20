import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import type { Region } from '../../contracts/index.ts';
import { prepareLayer } from '../layers.ts';
import { selectLayerWorkflow } from '../workflows.ts';

const dimensions = { width: 160, height: 96 };
const { width, height } = dimensions;
const inside = (r: Region, x: number, y: number) =>
  x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;
const frame = { x: 41, y: 8, width: 78, height: 80 };
const aperture = { x: 61, y: 25, width: 38, height: 54 };
const rim = { x: 55, y: 17, width: 50, height: 68 };
const signal = new AbortController().signal;
const common = { dimensions, sourceId: 'scene' };

function pixels(paint: (x: number, y: number) => number[]) {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rgba.set([...paint(x, y), 255], (y * width + x) * 4);
  }
  return rgba;
}

const pattern = (x: number, y: number) => {
  const relief = ((x + Math.floor(y / 8) * 4) % 8 < 3 ? 45 : 0) + (y % 8 === 0 ? 30 : 0);
  return [20, 75 + relief, 110 + relief];
};

test('fragmentary segmentation recovers connected rails without attached background or detached ornaments', async () => {
  for (const color of [[220, 156, 49], [202, 201, 218]]) {
    const rail = (x: number, y: number) => inside(rim, x, y) && !inside(aperture, x, y);
    const source = pixels((x, y) => {
      if (rail(x, y) || (x === 43 && y < 65)) return color.map(v => v - (x + y) % 24);
      // A wall inset touches both rails and differs from the rest of the scenery.
      if (inside(frame, x, y) && !inside(rim, x, y) && y < 80) return [35, 65, 160];
      return pattern(x, y);
    });
    const matte = new Uint8Array(frame.width * frame.height * 4);
    for (let x = 24; x < 51; x++) matte[(10 * frame.width + x) * 4] = 255;
    matte[(22 * frame.width + 25) * 4] = 255; // painted mark inside opening
    const operation = { ...common, kind: 'extract', region: frame };
    for (const version of ['v1', 'v2']) {
      const job = await prepareLayer({ requestId: 'frame', workflow: { id: 'biref-cut', version }, operation },
        'proof', async () => ({ source, opening: aperture }), signal);
      const { variant, result, provenance } = await job.finish(matte.slice());
      assert.ok(variant);
      let lost = 0, spill = 0;
      for (let i = 0; i < variant.alpha.length; i++) {
        const x = frame.x + i % frame.width, y = frame.y + Math.floor(i / frame.width);
        const a: number = variant.alpha[i]!;
        if (inside(aperture, x, y)) assert.equal(a, 0);
        if (!rail(x, y) && a) spill++;
        if (rail(x, y) && a < 128) lost++;
        assert.equal(result.rgba[i * 4 + 3], a);
        assert.equal(variant.unmasked[i * 4], source[(y * width + x) * 4]);
      }
      assert.equal(spill, 0);
      if (version === 'v1') assert.ok(lost > 1000);
      else {
        assert.equal(lost, 0);
        assert.deepEqual(provenance.settings, {
          restoredRailPixels: rim.width * rim.height - aperture.width * aperture.height - 27,
        });
      }
    }
  }
});

test('a patterned wall with no rail evidence is never converted to a rectangular frame', async () => {
  const source = pixels((x, y) => inside(frame, x, y) && !inside(aperture, x, y)
    ? pattern(x, y).toReversed() : pattern(x, y));
  const job = await prepareLayer({ requestId: 'frame', workflow: selectLayerWorkflow('extract'),
    operation: { ...common, kind: 'extract', region: frame } }, 'proof', async () => ({ source, opening: aperture }), signal);
  const matte = new Uint8Array(frame.width * frame.height * 4);
  matte[0] = 77;
  const { variant } = await job.finish(matte);
  assert.equal(variant!.alpha[0], 77);
  assert.ok(variant!.alpha.subarray(1).every(a => !a));
});

async function plate(regions: Region[], version: string, removed: number[]) {
  const source = pixels((x, y) => regions.some(r => inside(r, x, y)) ? removed : pattern(x, y));
  const operation = { ...common, kind: 'inpaint', regions, prompt: 'Empty courtyard' };
  const job = await prepareLayer({ requestId: 'plate', workflow: { id: 'flux-empty', version }, operation,
    seed: 42 }, 'proof', async () => ({ source }), signal);
  const guide = await sharp(job.upload.bytes).ensureAlpha().raw().toBuffer();
  return { guide, job };
}

test('overlapping removals spanning full rows preserve texture without sampling any hidden artwork', async () => {
  const regions = [{ x: 22, y: 9, width: 116, height: 77 },
    { x: 0, y: 38, width: 32, height: 58 }, { x: 128, y: 38, width: 32, height: 58 }];
  const at = (guide: Buffer, y: number) => new Set(Array.from({ length: 100 }, (_, x) => guide[(y * width + x + 30) * 4 + 1]));
  const old = await plate(regions, 'v1', [255, 0, 0]);
  assert.deepEqual([...at(old.guide, 64)], [128]);
  const { guide } = await plate(regions, 'v2', [255, 0, 0]);
  assert.ok(guide.equals((await plate(regions.toReversed(), 'v2', [0, 255, 255])).guide));
  for (const y of [24, 45, 64, 84]) assert.ok(at(guide, y).size > 1, 'texture at row ' + y);
  assert.ok(guide.every((v, i) => i % 4 !== 3 || v === 255));
});

test('a flat rectangular sampler scar is repaired from generated context, preserving a good result', async () => {
  const { job } = await plate([frame], 'v2', [255, 0, 0]);
  const generated = pixels((x, y) => pattern(x + 4, y).toReversed());
  const scar = pixels((x, y) => inside(frame, x, y) ? [0, 65, 90] : pattern(x + 4, y).toReversed());
  assert.ok(Buffer.from(generated).equals((await job.finish(generated.slice())).result.rgba));
  // A missing pixel or a detailed subject inside a smooth rim must
  // remain visible to downstream hole and residual checks.
  const hole = scar.slice();
  hole[3] = 0;
  assert.ok(Buffer.from(hole).equals((await job.finish(hole.slice())).result.rgba));
  const detailed = pixels((x, y) => inside(frame, x, y) && !inside(rim, x, y)
    ? [0, 65, 90] : pattern(x + 4, y).toReversed());
  assert.ok(Buffer.from(detailed).equals((await job.finish(detailed.slice())).result.rgba));
  const { result, provenance } = await job.finish(scar);
  assert.ok(provenance.settings && 'repairedRegions' in provenance.settings);
  assert.deepEqual(provenance.settings.repairedRegions, [0]);
  assert.equal(scar[(frame.y * width + frame.x) * 4], 0);
  let remaining = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!inside(frame, x, y)) assert.equal(result.rgba[i], generated[i]);
      else if (result.rgba[i]! < 100) remaining++;
    }
  }
  assert.equal(remaining, 0);
});
