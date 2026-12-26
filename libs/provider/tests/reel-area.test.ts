import assert from 'node:assert/strict';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { creativeWorker } from '../../../apps/worker/creative.ts';
import { runOperation } from '../../../apps/worker/index.ts';
import { openDatabase } from '../../persistence/src/index.ts';
import {
  chooseKeyColor, createComfyProvider, findReelArea, keyColors, reelAreaLimits, ReelAreaRefused,
  selectLayerWorkflow,
} from '../index.ts';
import { endpoint } from './endpoint.ts';

const size = { width: 576, height: 336 };
const { width, height } = size;
const checkpoint = 'flux1-dev-fp8.safetensors';
const unet = 'flux1-dev-kontext_fp8_scaled.safetensors';
const workflow = { id: 'flux-reel-area', version: 'v1' };
const operation = { kind: 'reelArea', sourceId: 'bare', dimensions: size } as const;
const signal = new AbortController().signal;
const green = keyColors[0];

type Shape = (x: number, y: number) => boolean;
const box = (left: number, top: number, right: number, bottom: number): Shape =>
  (x, y) => x >= left && x < right && y >= top && y < bottom;
const disc = (cx: number, cy: number, rx: number, ry = rx): Shape =>
  (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const either = (...shapes: Shape[]): Shape => (x, y) => shapes.some(shape => shape(x, y));
const without = (shape: Shape, ...cuts: Shape[]): Shape => (x, y) => shape(x, y) && !either(...cuts)(x, y);

// An arched top over a rectangle, with a quarter round bitten out of each lower corner and a scalloped sill.
const ornate = without(either(box(120, 110, 456, 270), disc(288, 110, 168, 66)),
  disc(120, 270, 28), disc(456, 270, 28), disc(220, 270, 14), disc(288, 270, 14), disc(356, 270, 14));

// A shaded scene with a wooden board where the frame stands.
const scene = Buffer.alloc(width * height * 4, 255);
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const shade = 40 + (x * 3 + y * 7) % 130;
    scene[i] = shade + 25;
    scene[i + 1] = shade + 10;
    scene[i + 2] = shade;
  }
}

/** Paint a shape as Kontext does: flat, or as a tint that keeps the light. Its edge is antialiased. */
function paint(shape: Shape, color = [0, 255, 0], { tint = false, over = scene } = {}) {
  const painted = Buffer.from(over);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let covered = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        if (shape(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4)) covered++;
      }
      if (!covered) continue;
      const i = (y * width + x) * 4;
      const light = tint ? 0.45 + over[i]! / 300 : 1;
      for (let c = 0; c < 3; c++) {
        const key = Math.min(255, color[c]! * light);
        painted[i + c] = Math.round(over[i + c]! + (key - over[i + c]!) * covered / 16);
      }
    }
  }
  return painted;
}

/** The scene with the shape's opening already in it, as a picture with a frame shows one. */
const opening = (shape: Shape, over = scene) => paint(shape, [20, 20, 20], { over });
const check = (shape: Shape, over = opening(shape), color = [0, 255, 0]) =>
  findReelArea(over, paint(shape, color, { over }), size, green);

/** How far, in pixels, the mask's edge strays from the painted shape's edge, both ways. */
function edgeDistance(mask: Uint8Array, shape: Shape) {
  const edge = (inside: (x: number, y: number) => boolean) => {
    const points: [number, number][] = [];
    for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
      if (inside(x, y) && !(inside(x - 1, y) && inside(x + 1, y) && inside(x, y - 1) && inside(x, y + 1))) {
        points.push([x, y]);
      }
    }
    return points;
  };
  const found = edge((x, y) => mask[y * width + x]! >= 128);
  const truth = edge((x, y) => shape(x + 0.5, y + 0.5));
  const farthest = (from: [number, number][], to: [number, number][]) => Math.max(...from.map(([x, y]) =>
    Math.sqrt(to.reduce((least, [u, v]) => Math.min(least, (x - u) ** 2 + (y - v) ** 2), Infinity))));
  return Math.max(farthest(found, truth), farthest(truth, found));
}

function found(shape: Shape, over = opening(shape), options = {}) {
  const area = findReelArea(over, paint(shape, [0, 255, 0], { over, ...options }), size, green);
  assert.ok(area.mask, area.mask ? '' : area.message);
  return area.mask;
}

test('the mask follows an arched top and ornate corners within 2 px, flat or tinted', () => {
  for (const tint of [false, true]) {
    const mask = found(ornate, opening(ornate), { tint });
    assert.ok(edgeDistance(mask, ornate) <= 2);
    assert.equal(mask[190 * width + 288], 255);
    assert.equal(mask[0], 0);
  }
});

test('the edge is soft by at most 2 px', () => {
  const mask = found(box(120, 80, 456, 260));
  const row = Array.from(mask.subarray(170 * width + 116, 170 * width + 125));
  assert.deepEqual(row, [0, 0, 0, 85, 170, 255, 255, 255, 255]);
});

test('holes are filled, and specks and thin leaks are removed', () => {
  // A moon the paint missed, a thread of paint across the frame and a speck beyond it.
  const shape = either(without(ornate, disc(288, 170, 30)), box(40, 180, 130, 183), disc(30, 30, 3));
  const mask = found(shape, opening(ornate));
  assert.equal(mask[170 * width + 288], 255);
  assert.equal(mask[181 * width + 60], 0);
  assert.equal(mask[30 * width + 30], 0);
  assert.ok(edgeDistance(mask, ornate) <= 2);
});

test('a patch that already had the key color is not part of the area unless enclosed', () => {
  const shape = box(120, 80, 456, 260);
  const over = paint(disc(470, 190, 22), [0, 255, 0], { over: opening(shape) });
  const mask = found(shape, over);
  assert.equal(mask[190 * width + 470], 0);
});

const refused: [string, string, Shape][] = [
  ['no key color', 'missing', () => false],
  ['an area off center', 'offCenter', box(20, 80, 300, 260)],
  ['two small areas', 'small', either(box(100, 120, 200, 220), box(376, 120, 476, 220))],
  ['a thin strip', 'small', box(60, 150, 516, 186)],
  ['a thin upright strip', 'small', box(260, 20, 316, 316)],
  ['an area split by a post', 'split', without(box(100, 70, 476, 270), box(270, 0, 306, 336))],
  ['paint that reaches the picture edge', 'large', box(120, 80, 456, 336)],
  ['nearly the whole picture', 'large', box(12, 12, 564, 324)],
  ['a ragged cross', 'broken', either(box(110, 140, 466, 200), box(250, 40, 326, 300))],
];
for (const [name, refusal, shape] of refused) {
  test('refuses ' + name + ' in plain words', () => {
    const area = check(shape);
    assert.equal(area.refusal, refusal);
    assert.equal(area.mask, undefined);
    assert.match(area.message!, /^This concept has no clear reel area inside a frame\. \S/);
  });
}

test('each size limit holds on both sides', () => {
  const answer = (w: number, h: number) =>
    check(box(288 - w / 2, 168 - h / 2, 288 + w / 2, 168 + h / 2)).refusal;
  assert.equal(reelAreaLimits.minWidth, 0.35);
  assert.equal(answer(204, 150), undefined);
  assert.equal(answer(198, 150), 'small');
  assert.equal(answer(260, 104), undefined);
  assert.equal(answer(260, 98), 'small');
  assert.equal(answer(210, 112), undefined);
  assert.equal(answer(204, 108), 'small');
  const moved = (dx: number) => check(box(168 + dx, 80, 408 + dx, 260)).refusal;
  assert.equal(moved(66), undefined);
  assert.equal(moved(72), 'offCenter');
});

test('the shape and position limits hold on both sides', () => {
  const answer = (shape: Shape) => check(shape).refusal;
  assert.equal(answer(box(48, 34, 528, 302)), undefined);
  assert.equal(answer(box(40, 30, 536, 306)), 'large');
  const lowered = (dy: number) => answer(box(168, 93 + dy, 408, 243 + dy));
  assert.equal(lowered(57), undefined);
  assert.equal(lowered(63), 'offCenter');
  // Two opposite corners cut from a rectangle leave two thirds of it, then five eighths.
  const notched = (side: number) => answer(without(box(138, 68, 438, 268),
    box(138, 68, 138 + side, 68 + side), box(438 - side, 268 - side, 438, 268)));
  assert.equal(notched(100), undefined);
  assert.equal(notched(108), 'broken');
  const beside = (w: number, h: number) => answer(either(box(120, 80, 456, 260), box(10, 100, 10 + w, 100 + h)));
  assert.equal(beside(80, 70), undefined);
  assert.equal(beside(90, 80), 'split');
});

test('the color limits hold on both sides', () => {
  const shape = box(120, 80, 456, 260);
  const answer = (color: number[], over = opening(shape)) => check(shape, over, color).refusal;
  assert.equal(answer([0, 255, 120]), undefined);
  assert.equal(answer([0, 255, 150]), 'missing');
  assert.equal(answer([40, 110, 40]), undefined);
  assert.equal(answer([40, 100, 40]), 'missing');
  const greenish = paint(shape, [0, 200, 0]);
  assert.equal(answer([0, 245, 0], greenish), undefined);
  assert.equal(answer([0, 235, 0], greenish), 'missing');
});

test('refuses a painted area whose edge the picture did not have', () => {
  const shape = box(120, 80, 456, 260);
  // A smooth sky, then the same sky with some of the opening's sides in it.
  const sky = Buffer.alloc(width * height * 4, 255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    sky.set([30, 60, 100 + Math.floor(y / 4)], (y * width + x) * 4);
  }
  const sides = (...rails: Shape[]) => check(shape, paint(either(...rails), [200, 180, 90], { over: sky })).refusal;
  const left = box(112, 72, 120, 268), top = box(112, 72, 464, 80), right = box(456, 72, 464, 268);
  assert.equal(sides(), 'unframed');
  const bottom = box(112, 260, 464, 268);
  assert.equal(sides(left, top, right, bottom), undefined);
  // Without a short side, five sixths of the edge is framed. Without a long one, only two thirds.
  assert.equal(sides(left, top, bottom), undefined);
  assert.equal(sides(left, top, right), 'unframed');
});

test('refuses a painting that adds the frame it painted inside', () => {
  const inner = box(120, 80, 456, 260);
  const before = opening(inner);
  // The rails appear only in the painting.
  const answer = (rails: Shape) => {
    const added = paint(rails, [255, 255, 255], { over: before });
    return findReelArea(before, paint(inner, [0, 255, 0], { over: added }), size, green).refusal;
  };
  const rails = without(box(106, 66, 470, 274), inner);
  assert.equal(answer(rails), 'repainted');
  // The band is shared out by length: all rails but the bottom are about two thirds of it.
  assert.equal(answer(without(rails, box(0, 260, 576, 336))), undefined);
  // All but the middle of the bottom rail is nearly nine tenths.
  assert.equal(answer(without(rails, box(220, 260, 356, 336))), 'repainted');
  // A rim that only just strays past the edge, as a glow does, is not a new frame.
  assert.equal(answer(without(box(117, 77, 459, 263), inner)), undefined);
});

test('asks for the key color the picture uses least', () => {
  assert.equal(chooseKeyColor(scene).name, 'bright green');
  assert.equal(chooseKeyColor(paint(box(0, 0, 576, 200), [20, 230, 30])).name, 'bright magenta');
});

async function loopback(t: Parameters<typeof endpoint>[0], painted: Buffer) {
  const png = await sharp(painted, { raw: { ...size, channels: 4 } }).png().toBuffer();
  return endpoint(t, png, checkpoint);
}
const framed = opening(ornate);
const resolve = async () => ({ source: framed });

test('the workflow paints with Kontext on core nodes and returns the mask with its evidence', async t => {
  const { origin, submitted, uploads } = await loopback(t, paint(ornate, [0, 255, 0], { over: framed }));
  const provider = createComfyProvider(origin, { resolve, localConceptLayers: true });
  assert.equal(await provider.probe(workflow), 'ready');
  const result = await runOperation(provider, { requestId: 'reels', workflow, operation, seed: 7 }, signal);
  assert.deepEqual(result.dimensions, size);
  const gray = result.rgba.filter((_, i) => i % 4 === 0);
  assert.ok(edgeDistance(gray, ornate) <= 2);
  assert.ok(result.rgba.every((value, i) => value === (i % 4 === 3 ? 255 : gray[i >> 2])));
  const { layer } = result;
  assert.equal(layer!.processing, 'reel-area-v1');
  assert.equal(layer!.seed, 7);
  assert.equal(layer!.settings!.keyColor, 'bright green');
  assert.equal(result.model, unet);

  const { prompt: graph } = await submitted;
  assert.deepEqual([...new Set(Object.values(graph).map(node => node.class_type))].sort(), ['CLIPTextEncode',
    'CheckpointLoaderSimple', 'EmptySD3LatentImage', 'FluxGuidance', 'KSampler', 'LoadImage', 'ReferenceLatent',
    'SaveImage', 'UNETLoader', 'VAEDecode', 'VAEEncode']);
  assert.deepEqual(graph['13']!.inputs, { unet_name: unet, weight_dtype: 'default' });
  assert.deepEqual(graph['5']!.inputs, { ...size, batch_size: 1 });
  assert.deepEqual(graph['8']!.inputs.images, ['7', 0]);
  assert.equal(graph['2']!.inputs.text, layer!.settings!.prompt);
  assert.equal(graph['2']!.inputs.text, 'Fill the whole area inside the frame in the middle of the picture, where the '
    + 'reels of a slot machine would show, with one flat solid bright green color, right up to the inner edge of the '
    + 'frame on every side. Keep the frame itself and everything outside it exactly as it is, in the same place and '
    + 'at the same size, with the same colors, lighting and painted style.');
  const sent = await sharp(await uploads[0]!.arrayBuffer()).ensureAlpha().raw().toBuffer();
  assert.ok(sent.equals(framed));
});

test('a painting without a reel area is refused and keeps what it judged', async t => {
  const painted = paint(box(20, 80, 300, 260), [0, 255, 0], { over: framed });
  const { origin } = await loopback(t, painted);
  const provider = createComfyProvider(origin, { resolve, localConceptLayers: true });
  await assert.rejects(provider.run({ requestId: 'reels', workflow, operation }, signal), error => {
    assert.ok(error instanceof ReelAreaRefused);
    assert.equal(error.kind, 'failed');
    assert.equal(error.refusal, 'offCenter');
    assert.match(error.message, /no clear reel area inside a frame/);
    assert.deepEqual(Buffer.from(error.painted), painted);
    return true;
  });
});

test('without its own grant the workflow is unknown and nothing is sent', async t => {
  const { origin, requests } = await loopback(t, paint(ornate, [0, 255, 0], { over: framed }));
  assert.deepEqual(selectLayerWorkflow('reelArea'), workflow);
  for (const options of [{}, { localRedesign: true }, { localRedesign: 'control' as const }]) {
    const provider = createComfyProvider(origin, { resolve, ...options });
    assert.equal(await provider.probe(workflow), 'unknown_workflow');
    await assert.rejects(provider.run({ requestId: 'reels', workflow, operation }, signal), { kind: 'unavailable' });
  }
  assert.deepEqual(requests, []);
});

test('the grant does not open the redesign workflows', async t => {
  const { origin, requests } = await loopback(t, paint(ornate, [0, 255, 0], { over: framed }));
  const provider = createComfyProvider(origin, { localConceptLayers: true });
  for (const id of ['flux-kontext', 'flux-control', 'flux-outline']) {
    assert.equal(await provider.probe({ id, version: 'v1' }), 'unknown_workflow');
  }
  assert.deepEqual(requests, []);
});

test('only the local app worker grants it, not the packaged worker or a test harness', async t => {
  const { origin, requests } = await loopback(t, paint(ornate, [0, 255, 0], { over: framed }));
  const root = mkdtempDisposableSync(join(tmpdir(), 'reel-area-'));
  const db = openDatabase(join(root.path, 'db.sqlite'));
  t.after(() => { db.close(); root.remove(); });
  const probe = (options?: Parameters<typeof creativeWorker>[2]) =>
    creativeWorker(db, root.path, options).provider(origin).probe!(workflow);
  // The packaged server passes no options. The others are the test harnesses' grants.
  for (const options of [undefined, { localRedesign: true }, { localControl: true }, { localComparison: true }]) {
    assert.equal(await probe(options), 'unknown_workflow');
  }
  assert.deepEqual(requests, []);
  assert.equal(await probe({ localMaterialRouting: true }), 'ready');
});

test('each missing model or node is reported', async t => {
  const { origin, fake } = await loopback(t, paint(ornate, [0, 255, 0], { over: framed }));
  const provider = createComfyProvider(origin, { localConceptLayers: true });
  for (const [folder, file] of [['diffusion_models', unet], ['checkpoints', checkpoint]] as const) {
    fake.files.set(folder, []);
    assert.equal(await provider.probe(workflow), 'missing_dependency');
    fake.files.set(folder, [file]);
  }
  fake.missing = 'ReferenceLatent';
  assert.equal(await provider.probe(workflow), 'missing_dependency');
});
