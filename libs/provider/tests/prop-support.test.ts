import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { prepareLayer } from '../layers.ts';
import { prepareUploadedLayer } from './upload.ts';

const size = { width: 192, height: 144 };
const region = { x: 0, y: 0, ...size };
const signal = new AbortController().signal;
const pixel = (x: number, y: number) => y * size.width + x;

function fixture(kind: 'wide' | 'tall' | 'detached' | 'floor' | 'shadow') {
  const alpha = new Uint8Array(size.width * size.height);
  const rgb = Buffer.alloc(alpha.length * 4);
  for (let y = 0; y < size.height; y++) for (let x = 0; x < size.width; x++) {
    const i = pixel(x, y);
    const tall = kind === 'tall';
    const body = y >= 36 && y < 78 && x >= 54 && x < (tall ? 110 : 140);
    const tail = tall && x >= (y < 78 ? 102 : 116) && x < 125 && y >= 68 && y < 109;
    const bottom = tall ? 125 + Math.floor((x - 92) / 16) : 106;
    const base = x >= (tall ? 57 : 37) && x < (tall ? 116 : 155) && y >= (kind === 'detached' ? 84 : 78) && y < bottom;
    const floor = y >= 106 ? 225 : 211;
    const color = body || tail ? [53, 63, 74]
      : base && kind !== 'floor' && kind !== 'shadow' ? [x < 93 ? 166 : 143, 133, 105]
      : kind === 'shadow' && y >= 78 && y < 108 ? Array(3).fill(floor - Math.max(0, 23 - Math.abs(x - 95) / 3))
      : [floor, floor - 3, floor - 7];
    rgb.set([...color, 255], i * 4);
    alpha[i] = body || tail ? 255 : 0;
  }
  return { rgb, alpha };
}

async function register(f: ReturnType<typeof fixture>) {
  const job = await prepareLayer({ requestId: 'support', workflow: { id: 'flux-artwork', version: 'v2' },
    operation: { kind: 'regenerate', sourceId: 'reference', prompt: 'One isolated object', dimensions: size, region } },
  'support', async () => ({ source: f.rgb }), signal);
  const decoded = await sharp(f.rgb, { raw: { ...size, channels: 4 } })
    .resize({ ...job.size, kernel: 'nearest' }).raw().toBuffer();
  const mask = await sharp(f.alpha, { raw: { ...size, channels: 1 } })
    .resize({ ...job.size, kernel: 'nearest' }).greyscale().raw().toBuffer();
  for (let i = 0; i < mask.length; i++) decoded[i * 4 + 3] = mask[i]!;
  const { variant, result } = await job.finish(decoded);
  assert.ok(variant);
  return { variant, result };
}

for (const kind of ['wide', 'tall'] as const) test('independent registration restores the bounded ' + kind + ' support', async () => {
  const { result, variant } = await register(fixture(kind));
  const base = pixel(75, kind === 'wide' ? 102 : 120);
  assert.equal(variant.alpha[base], 255);
  assert.deepEqual([...result.rgba.subarray(4 * base, 4 * base + 3)], [...variant.unmasked.subarray(4 * base, 4 * base + 3)]);
  assert.equal(variant.alpha[pixel(35, 97)], 0);
  assert.equal(variant.alpha[pixel(130, 128)], 0);
  assert.ok(variant.effects?.shadow[4 * pixel(75, kind === 'wide' ? 107 : 127) + 3]);
});

for (const kind of ['detached', 'floor', 'shadow'] as const) test('independent registration preserves transparency for ' + kind, async () => {
  const { variant } = await register(fixture(kind));
  assert.equal(variant.alpha[pixel(75, 100)], 0);
});

async function guide(keep: { x: number; y: number }) {
  const { rgb, alpha } = fixture('wide');
  const job = await prepareUploadedLayer({ requestId: 'support-edit', workflow: { id: 'guided-mask', version: 'v2' },
    operation: { kind: 'refine', sourceId: 'generated', maskId: 'prior', dimensions: size,
      marks: [{ mode: 'keep', points: [keep], radius: 2 }, { mode: 'remove', points: [{ x: 51.5, y: 97.5 }], radius: 2 }] } },
  'support-edit', async () => ({ source: rgb, prior: { sourceId: 'generated', maskId: 'prior', region, bounds: region, alpha } }), signal);
  return sharp(job.upload.bytes).removeAlpha().raw().toBuffer();
}

test('a Keep seed on the bounded support extends coverage while Remove retains precedence', async () => {
  const guidePixels = await guide({ x: 75.5, y: 98.5 });
  assert.equal(guidePixels[3 * pixel(42, 100) + 1], 255);
  assert.deepEqual([...guidePixels.subarray(3 * pixel(51, 97), 3 * pixel(51, 97) + 3)], [0, 0, 255]);
  assert.equal(guidePixels[3 * pixel(75, 108) + 1], 0);
});

test('a Keep seed outside the bounded support affects only the marked pixels', async () => {
  const guidePixels = await guide({ x: 75.5, y: 110.5 });
  assert.equal(guidePixels[3 * pixel(75, 110) + 1], 255);
  assert.equal(guidePixels[3 * pixel(75, 100) + 1], 0);
});
