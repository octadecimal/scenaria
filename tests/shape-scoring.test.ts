import assert from 'node:assert/strict';
import test from 'node:test';
import { placeShape, prepareShape } from '../tools/trial-shapes.ts';
import { changedOutside, scoreContact, scoreHandles, scoreLeaf, scoreObject, scorePedestal } from './shape-scoring.ts';

function drawing(rows: string[]) {
  const width = rows[0]!.length;
  return { width, height: rows.length, alpha: Uint8Array.from(rows.join(''), cell => cell === '#' ? 255 : 0) };
}

test('a pedestal passes on its width relative to the statue, not its size', () => {
  const original = { statue: { left: 20, right: 120 }, pedestal: { left: 10, right: 130 } };
  assert.equal(scorePedestal(original, { statue: { left: 0, right: 50 }, pedestal: { left: 0, right: 84 } }).pass, true);
  assert.equal(scorePedestal(original, { statue: { left: 0, right: 50 }, pedestal: { left: 0, right: 83 } }).pass, false);
  // Enlarging the whole prop changes nothing.
  assert.equal(scorePedestal(original, { statue: { left: 0, right: 200 }, pedestal: { left: 0, right: 240 } }).gain, 1);
});

test('a leaf needs its direction, length and area', () => {
  const fruit = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const stem = { left: 48, right: 52 };
  const leaf = (tip: number, half: number) => {
    const base = { x: 50, y: -20 }, end = { x: tip, y: -20 }, middle = (50 + tip) / 2;
    return { base, tip: end, outline: [base, { x: middle, y: -20 - half }, end, { x: middle, y: -20 + half }] };
  };
  assert.deepEqual(scoreLeaf({ fruit, stem, leaf: leaf(100, 16) }), { right: true, length: .5, area: .08, pass: true });
  assert.equal(scoreLeaf({ fruit, stem, leaf: leaf(98, 40) }).pass, false);
  assert.equal(scoreLeaf({ fruit, stem, leaf: leaf(110, 13) }).pass, false);
  const left = scoreLeaf({ fruit, stem, leaf: leaf(-10, 20) });
  assert.equal(left.right, false);
  assert.equal(left.pass, false);
  assert.equal(scoreLeaf({ fruit, stem }).pass, false);
});

test('a handle needs a hole in the finished cutout on each side', () => {
  const urn = [
    '..............',
    '.####....####.',
    '.#..######..#.',
    '.#..######..#.',
    '.############.',
    '....######....',
    '..............',
  ];
  const marks = { body: { left: 4, right: 10 }, total: { left: 1, right: 13 }, holes: {
    left: { left: 2, right: 4, top: 1, bottom: 5 }, right: { left: 10, right: 12, top: 1, bottom: 5 } } };
  assert.deepEqual(scoreHandles(marks, drawing(urn)), { span: 2, left: true, right: true, pass: true });
  assert.equal(scoreHandles({ ...marks, total: { left: 3, right: 10.7 } }, drawing(urn)).pass, false);
  const filled = drawing(urn.map(row => row.replace('.#..#', '.####')));
  assert.deepEqual(scoreHandles(marks, filled), { span: 2, left: false, right: true, pass: false });
  const broken = drawing(urn.with(4, '.##.#########.'));
  assert.equal(scoreHandles(marks, broken).left, false);
  assert.equal(scoreHandles({ ...marks, holes: { left: marks.holes.left } }, drawing(urn)).pass, false);
});

test('the prop is one object clear of the image edge', () => {
  assert.equal(scoreObject(drawing(['.....', '.##..', '...#.', '.....'])).pass, true);
  assert.equal(scoreObject(drawing(['......', '.##.#.', '......'])).pass, false);
  assert.equal(scoreObject(drawing(['.....', '.##..', '.##..'])).pass, false);
  assert.equal(scoreObject(drawing(['...'])).pass, false);
});

test('contact and scene changes are measured after placement', () => {
  assert.equal(scoreContact(104, 100, .5).pass, true);
  assert.equal(scoreContact(105, 100, .5).pass, false);
  assert.equal(scoreContact(96, 100, 1).pass, false);
  const before = new Uint8Array(12), after = Uint8Array.from([0, 0, 0, 0, 9, 9, 9, 9, 0, 0, 0, 1]);
  assert.equal(changedOutside(before, after, Uint8Array.of(0, 1, 0)), 1);
  assert.equal(changedOutside(before, after, Uint8Array.of(0, 1, 1)), 0);
});

test('only a fresh design takes the original height', () => {
  const size = { width: 8, height: 12 };
  const rgba = new Uint8Array(8 * 12 * 4);
  for (let y = 2; y < 10; y++) for (let x = 2; x < 6; x++) rgba[(y * 8 + x) * 4 + 3] = 255;
  assert.deepEqual(placeShape('fresh', size, rgba, 16), { pivot: { x: 4, y: 10 }, scale: 2 });
  assert.equal(placeShape('outline', size, rgba, 16).scale, 1);
});

test('the redrawn outline takes its edges and starting colors from one picture', async () => {
  const dimensions = { width: 64, height: 64 }, region = { x: 8, y: 0, width: 48, height: 64 };
  const source = new Uint8Array(64 * 64 * 4).fill(255);
  const mask = new Uint8Array(48 * 64);
  for (let y = 16; y < 56; y++) mask.fill(255, y * 48 + 12, y * 48 + 36);
  const input = { prompt: 'A lantern with a wider base', seed: 7, region, dimensions, source, mask };
  const [variant, fresh, outline] = await Promise.all((['variant', 'fresh', 'outline'] as const)
    .map(method => prepareShape({ ...input, method }, 'shape')));
  assert.deepEqual([variant, fresh, outline].map(job => job!.workflow.id), ['flux-variant', 'flux-artwork', 'flux-control']);
  assert.equal(fresh!.upload, undefined);
  const { graph, size, upload } = outline!;
  assert.deepEqual(graph['5'], variant!.graph['5']);
  assert.deepEqual([graph['14']!.inputs.image, graph['6']!.inputs.latent_image, graph['6']!.inputs.positive],
    [['9', 0], ['5', 0], ['15', 0]]);
  assert.equal(graph['6']!.inputs.denoise, variant!.graph['6']!.inputs.denoise);
  assert.deepEqual(size, variant!.size);
  assert.deepEqual(upload, variant!.upload);
  const custom = await prepareShape({ ...input, method: 'outline', denoise: .9 }, 'shape');
  assert.equal(custom.graph['6']!.inputs.denoise, .9);
});
